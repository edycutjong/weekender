// Canonical call JSON + memo format (protocol invariant 1).
// The sealed bytes: keys sorted, no whitespace, UTF-8; per field kind: bps 1 decimal, prices and slopes 8 significant digits,
// timestamps ISO-8601 UTC strings, counts integers. sha256(canonical(call)) is the memo's hash field.
// memoBody(call) is the memo's call field: per ticker `Ŝ:lo:hi` in whole bps (x = band not available) or `NC`.
import { createHash } from "node:crypto";
import type { Ticker } from "./tickers.ts";

export interface CallItemJson {
  ticker: Ticker; status: "call" | "abstain" | "no-call"; reason: string | null;
  pF: number | null; pA: number | null; rBps: number | null; rSolBps: number | null;
  beta: number | null; betaWindows: number; betaWeekends: number; sBps: number | null; restBps: number | null;
  sigma: number | null; model: number | null; shat: number | null; lo: number | null; hi: number | null; floorBps: number;
}

export interface CallJson {
  v: 1;
  ruleHash: string; // sha256 of RULE.md
  blockId: string; // e.g. 2026-W50
  anchorUtc: string; // 2026-12-13T22:00:00Z
  openUtc: string; // the NYSE open the call is for
  outcomeUtc: string; // O (first ladder step)
  builtAtUtc: string; // when the call JSON was built (just before signing; the chain blockTime is the proof)
  builtLagMin: number; // minutes from the anchor to builtAtUtc
  cluster: "mainnet" | "devnet" | "localnet";
  replay: boolean; // true = a rehearsal on a past (already opened) weekend, never scored as a live call
  inputsSha256: string; // sha256 of the canonical input snapshot (data/calls/<block>.inputs.json.gz holds it gzipped)
  ahat: number | null; chat: number | null; b2hat: number | null;
  fitRows: number; fitWeekends: number; residuals: number; q10: number | null; q90: number | null;
  items: CallItemJson[];
}

type Kind = "bps" | "sig8" | "int" | "str" | "bool" | "q";
const KIND: Record<string, Kind> = {
  rBps: "bps", rSolBps: "bps", sBps: "bps", restBps: "bps", sigma: "bps", model: "bps", shat: "bps", lo: "bps", hi: "bps", floorBps: "bps",
  pF: "sig8", pA: "sig8", beta: "sig8", ahat: "sig8", chat: "sig8", b2hat: "sig8", q10: "sig8", q90: "sig8",
  v: "int", betaWindows: "int", betaWeekends: "int", builtLagMin: "int", fitRows: "int", fitWeekends: "int", residuals: "int",
};

const fixed1 = (x: number) => { const s = (Math.round(x * 10) / 10).toFixed(1); return s === "-0.0" ? "0.0" : s; };
/** 8 significant digits, plain JSON number text (toPrecision may give exponent notation for tiny values; still valid JSON). */
const sig8 = (x: number) => { const s = Number(x.toPrecision(8)).toString(); return s === "-0" ? "0" : s; };

function num(key: string, x: number): string {
  if (!Number.isFinite(x)) throw new Error(`canonical: non-finite number at ${key}`);
  const k = KIND[key];
  if (k === "bps") return fixed1(x);
  if (k === "sig8") return sig8(x);
  if (k === "int") { if (!Number.isInteger(x)) throw new Error(`canonical: ${key} must be an integer`); return String(x); }
  throw new Error(`canonical: no number kind declared for key "${key}"`);
}

function ser(v: unknown, key: string): string {
  if (v === null) return "null";
  if (typeof v === "number") return num(key, v);
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) return "[" + v.map((x) => ser(x, key)).join(",") + "]";
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return "{" + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + ser(o[k], k)).join(",") + "}";
  }
  throw new Error(`canonical: unsupported value at ${key}`);
}

/** Canonical bytes of a call (or any object whose numeric keys are declared in KIND). */
export const canonical = (x: unknown): string => ser(x, "");
export const sha256Hex = (s: string | Uint8Array) => createHash("sha256").update(s).digest("hex");
export const callSha256 = (call: CallJson) => sha256Hex(canonical(call));

/** Whole bps, half away from zero, never "-0". */
export const wholeBps = (x: number) => { const r = Math.sign(x) * Math.round(Math.abs(x)); return r === 0 ? "0" : String(r); };

/** The memo's call field: the sealed call itself, readable on any explorer without our JSON. */
export function memoBody(call: Pick<CallJson, "items">): string {
  return call.items
    .map((it) => (it.shat === null ? `${it.ticker}:NC` : `${it.ticker}:${wholeBps(it.shat)}:${it.lo === null ? "x" : wholeBps(it.lo)}:${it.hi === null ? "x" : wholeBps(it.hi)}`))
    .join(",");
}

/** Anchor as written in the memo: minutes precision, e.g. 2026-12-13T22:00Z. */
export const memoAnchor = (iso: string) => iso.slice(0, 16) + "Z";

/** The full desk memo: wd1|<block>|<anchor>|<rule-hash8>|<call field>|sha256:<64 hex>. */
export function deskMemo(call: CallJson, prefix = "wd1"): string {
  return [prefix, call.blockId, memoAnchor(call.anchorUtc), call.ruleHash.slice(0, 8), memoBody(call), `sha256:${callSha256(call)}`].join("|");
}

export interface ParsedItem { ticker: string; nc: boolean; shat: number | null; lo: number | null; hi: number | null }
export type ParsedMemo =
  | { kind: "call"; blockId: string; anchor: string; ruleHash8: string; body: string; items: ParsedItem[]; sha256: string }
  | { kind: "rule"; ruleSha256: string }
  | { kind: "record"; ruleSha256: string; backtestSha256: string }
  | { kind: "outside"; blockId: string; items: { ticker: string; dir: "up" | "down" | "flat" }[] }
  | { kind: "malformed"; text: string; why: string };

const INT = /^-?\d+$/;
const HEX64 = /^[0-9a-f]{64}$/;

/** Parse a memo text. RPC `memo` fields look like "[220] wd1|…" (length prefix, several memos joined by "; "): strip it first with memoTexts(). */
export function parseMemo(text: string): ParsedMemo {
  const bad = (why: string): ParsedMemo => ({ kind: "malformed", text, why });
  const f = text.split("|");
  if (f[0] === "wd1rule") return f.length === 2 && HEX64.test(f[1]) ? { kind: "rule", ruleSha256: f[1] } : bad("wd1rule needs one 64-hex field");
  if (f[0] === "wd1rec") return f.length === 3 && HEX64.test(f[1]) && HEX64.test(f[2]) ? { kind: "record", ruleSha256: f[1], backtestSha256: f[2] } : bad("wd1rec needs two 64-hex fields");
  if (f[0] === "wd1u") {
    if (f.length !== 3) return bad("wd1u needs 3 fields");
    const items = f[2].split(",").map((x) => x.split(":"));
    if (!items.length || items.some((x) => x.length !== 2 || !["up", "down", "flat"].includes(x[1]))) return bad("wd1u item must be TICKER:up|down|flat");
    return { kind: "outside", blockId: f[1], items: items.map(([ticker, dir]) => ({ ticker, dir: dir as "up" | "down" | "flat" })) };
  }
  if (f[0] !== "wd1") return bad("unknown prefix");
  if (f.length !== 6) return bad("wd1 needs 6 fields");
  const [, blockId, anchor, ruleHash8, body, shaField] = f;
  if (!/^\d{4}-W\d{2}/.test(blockId)) return bad("block id");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(anchor)) return bad("anchor");
  if (!/^[0-9a-f]{8}$/.test(ruleHash8)) return bad("rule hash8");
  if (!shaField.startsWith("sha256:") || !HEX64.test(shaField.slice(7))) return bad("sha256 field");
  const items: ParsedItem[] = [];
  for (const it of body.split(",")) {
    const p = it.split(":");
    if (p.length === 2 && p[1] === "NC") { items.push({ ticker: p[0], nc: true, shat: null, lo: null, hi: null }); continue; }
    if (p.length !== 4 || !INT.test(p[1]) || !(INT.test(p[2]) || p[2] === "x") || !(INT.test(p[3]) || p[3] === "x")) return bad(`item ${it}`);
    items.push({ ticker: p[0], nc: false, shat: Number(p[1]), lo: p[2] === "x" ? null : Number(p[2]), hi: p[3] === "x" ? null : Number(p[3]) });
  }
  return { kind: "call", blockId, anchor, ruleHash8, body, items, sha256: shaField.slice(7) };
}

/** Split an RPC memo field ("[n] text; [m] text") into the memo texts. */
export function memoTexts(field: string | null | undefined): string[] {
  if (!field) return [];
  const out: string[] = [];
  const re = /\[(\d+)\] /g;
  let m: RegExpExecArray | null;
  let pos = 0;
  while ((m = re.exec(field))) {
    if (m.index !== pos) break;
    const n = Number(m[1]);
    const start = m.index + m[0].length;
    const bytes = Buffer.from(field.slice(start), "utf8").subarray(0, n).toString("utf8");
    out.push(bytes);
    pos = start + bytes.length;
    if (field.startsWith("; ", pos)) pos += 2;
    re.lastIndex = pos;
  }
  return out.length ? out : [field];
}
