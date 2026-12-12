"use client";
// In-browser verification. For each receipt: fetch the transaction (through /api/verify, or straight from an RPC you type in),
// decode the memo from the Memo instruction's bytes, fetch the published file, hash it here with crypto.subtle, and compare.
// The explorer link is the third, independent check.
import { useEffect, useRef, useState } from "react";
import { memoBodyOf, memoFromTx, sha256HexOf, type Check } from "./verify-core";

export interface Receipt {
  id: string;
  title: string;
  note: string;
  kind: "rule" | "record" | "call";
  cluster: "mainnet" | "devnet";
  signature: string;
  desk: string;
  explorer: string;
  file: string; // byte-exact published file to hash
  fileLabel: string;
  ruleFile?: string; // for "record": the RULE.md bytes
  openIso?: string; // for "call": the bell; a seal must land before it
  anchorIso?: string;
  replay?: boolean;
}

type State = { running: boolean; checks: Check[]; source?: string; error?: string };

async function fetchTx(sig: string, cluster: string, ownRpc: string): Promise<{ tx: any; source: string }> {
  if (ownRpc) {
    const r = await fetch(ownRpc, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "finalized" }] }) });
    const j = await r.json();
    if (j.error) throw new Error(j.error.message ?? "RPC error");
    if (!j.result) throw new Error("transaction not found on that RPC (wrong cluster?)");
    return { tx: j.result, source: `your RPC (${new URL(ownRpc).host})` };
  }
  const r = await fetch(`/api/verify?sig=${encodeURIComponent(sig)}&cluster=${cluster}`);
  const j = await r.json();
  if (!r.ok || !j.tx) throw new Error(j.error ?? `HTTP ${r.status}`);
  return { tx: j.tx, source: j.source };
}

const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;
const bytesOf = async (url: string) => { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };

async function run(rc: Receipt, ownRpc: string): Promise<State> {
  const checks: Check[] = [];
  const { tx, source } = await fetchTx(rc.signature, rc.cluster, ownRpc);
  checks.push({ label: "landed", ok: tx.meta?.err === null, detail: tx.meta?.err === null ? `slot ${tx.slot}, ${new Date(tx.blockTime * 1000).toISOString().replace(".000Z", "Z")}` : `failed: ${JSON.stringify(tx.meta?.err)}` });
  const signer = tx.transaction?.message?.accountKeys?.[0];
  checks.push({ label: "signer", ok: signer === rc.desk, detail: signer === rc.desk ? `the desk (${rc.desk.slice(0, 4)}…${rc.desk.slice(-4)})` : `${signer} is not the desk` });
  const memos = memoFromTx(tx);
  const memo = memos.find((m) => m.startsWith(rc.kind === "rule" ? "wd1rule|" : rc.kind === "record" ? "wd1rec|" : "wd1|"));
  checks.push({ label: "memo", ok: !!memo, detail: memo ? "decoded from the Memo instruction bytes" : `no ${rc.kind} memo in ${JSON.stringify(memos)}` });
  if (!memo) return { running: false, checks, source };
  const f = memo.split("|");
  const file = await bytesOf(rc.file);
  const h = await sha256HexOf(file);
  if (rc.kind === "rule") {
    checks.push({ label: "sha256", ok: h === f[1], detail: `${rc.fileLabel} hashes to ${short(h)} here; memo says ${short(f[1])}` });
  } else if (rc.kind === "record") {
    const rh = await sha256HexOf(await bytesOf(rc.ruleFile!));
    checks.push({ label: "rule", ok: rh === f[1], detail: `RULE.md ${short(rh)} vs memo ${short(f[1])}` });
    checks.push({ label: "sha256", ok: h === f[2], detail: `${rc.fileLabel} hashes to ${short(h)} here; memo says ${short(f[2])}` });
  } else {
    const shaField = f[5]?.replace("sha256:", "") ?? "";
    checks.push({ label: "sha256", ok: h === shaField, detail: `call JSON hashes to ${short(h)} here; memo says ${short(shaField)}` });
    let body = "";
    try { body = memoBodyOf(JSON.parse(new TextDecoder().decode(file))); } catch { body = "(unparseable JSON)"; }
    checks.push({ label: "call field", ok: body === f[4], detail: body === f[4] ? `the JSON's calls round to the memo: ${f[4].length > 64 ? f[4].slice(0, 64) + "…" : f[4]}` : `JSON gives ${body}; memo says ${f[4]}` });
    if (rc.openIso) {
      const before = tx.blockTime * 1000 < Date.parse(rc.openIso);
      checks.push({ label: "timing", ok: rc.replay ? null : before,
        detail: before ? `landed ${Math.round((Date.parse(rc.openIso) - tx.blockTime * 1000) / 60000)} min before the bell` : `landed AFTER the bell${rc.replay ? " — a replay rehearsal, labelled late; never counted as a sealed call" : " — LATE, not scored"}` });
    }
  }
  return { running: false, checks, source };
}

export default function Verify({ receipts }: { receipts: Receipt[] }) {
  const [st, setSt] = useState<Record<string, State>>({});
  const [ownRpc, setOwnRpc] = useState("");
  const go = async (rc: Receipt) => {
    setSt((s) => ({ ...s, [rc.id]: { running: true, checks: [] } }));
    try { const r = await run(rc, ownRpc.trim()); setSt((s) => ({ ...s, [rc.id]: r })); }
    catch (e: any) { setSt((s) => ({ ...s, [rc.id]: { running: false, checks: [], error: e.message } })); }
  };
  const all = async () => { for (const rc of receipts) await go(rc); };
  // Run once, by itself, when the panel first scrolls into view: the reader sees the verdicts without having to ask.
  const box = useRef<HTMLDivElement>(null), ran = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { if (!ran.current && es.some((e) => e.isIntersecting)) { ran.current = true; io.disconnect(); void all(); } }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="verify" ref={box}>
      {receipts.map((rc) => {
        const s = st[rc.id];
        const verdict = s && !s.running && !s.error ? (s.checks.every((c) => c.ok !== false) ? (rc.replay ? "MATCH · LATE REHEARSAL" : "MATCH") : "MISMATCH") : null;
        return (
          <div className="v-item" key={rc.id}>
            <div>
              <div className="v-title">{rc.title} {verdict && <span className={`stamp stamp-sm ${verdict === "MISMATCH" ? "st-miss" : rc.replay ? "st-replay" : "st-hit"} stamp-in`}>{verdict}</span>}</div>
              <div className="muted" style={{ fontSize: 16 }}>{rc.note}</div>
              <div className="v-memo">{rc.cluster.toUpperCase()} · {rc.signature.slice(0, 20)}…</div>
              <div className="v-links"><a href={rc.explorer} rel="noopener" target="_blank">Open on Solana Explorer ↗</a><a href={rc.file} target="_blank">{rc.fileLabel} (the bytes hashed) ↗</a></div>
            </div>
            <div><button type="button" className="btn" onClick={() => go(rc)} disabled={s?.running}>{s?.running ? "CHECKING…" : s ? "RE-CHECK" : "VERIFY"}</button></div>
            {s && (s.error ? <ul className="v-checks" aria-live="polite"><li><span className="v-bad">ERROR</span><span>{s.error}</span></li></ul> : (
              <ul className="v-checks" aria-live="polite">
                {s.checks.map((c) => <li key={c.label}><span className={c.ok === true ? "v-ok" : c.ok === false ? "v-bad" : "v-info"}>{c.ok === true ? "✓ " : c.ok === false ? "✗ " : "· "}{c.label.toUpperCase()}</span><span>{c.detail}</span></li>)}
                {s.source && <li><span className="v-info">· SOURCE</span><span>transaction read from {s.source}</span></li>}
              </ul>
            ))}
          </div>
        );
      })}
      <div className="v-own">
        <label htmlFor="own-rpc"><b className="display" style={{ letterSpacing: ".08em" }}>Your own RPC</b> (optional — the browser asks it directly):</label>
        <input id="own-rpc" type="url" inputMode="url" placeholder="https://api.devnet.solana.com" value={ownRpc} onChange={(e) => setOwnRpc(e.target.value)} />
        <button type="button" className="btn btn-ghost" onClick={all}>RE-VERIFY ALL</button>
      </div>
    </div>
  );
}
