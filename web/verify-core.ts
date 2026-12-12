// Browser-safe verification helpers (no node imports). The in-page "Verify" runs these on bytes it fetched itself:
// the memo is decoded from the transaction's Memo-program instruction data, and every hash is recomputed with crypto.subtle.
// tests/verify-core.test.ts proves memoBodyOf() equals lib/canonical.ts memoBody() and memoFromTx() reads the recorded transactions.
export const MEMO_PROGRAMS = ["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo"];
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Decode(s: string): Uint8Array {
  const bytes: number[] = [];
  for (const ch of s) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error(`not base58: ${ch}`);
    let carry = v;
    for (let i = 0; i < bytes.length; i++) { carry += bytes[i] * 58; bytes[i] = carry & 0xff; carry >>= 8; }
    while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  for (const ch of s) { if (ch === "1") bytes.push(0); else break; }
  return Uint8Array.from(bytes.reverse());
}

/** Memo texts of a getTransaction (encoding "json") result, decoded from the instruction data of the Memo program(s). */
export function memoFromTx(tx: any): string[] {
  const msg = tx?.transaction?.message;
  if (!msg) return [];
  const keys: string[] = msg.accountKeys ?? [];
  const out: string[] = [];
  for (const ix of msg.instructions ?? []) {
    const pid = keys[ix.programIdIndex];
    if (MEMO_PROGRAMS.includes(pid)) out.push(new TextDecoder().decode(base58Decode(ix.data)));
  }
  return out;
}

const wholeBps = (x: number) => { const r = Math.sign(x) * Math.round(Math.abs(x)); return r === 0 ? "0" : String(r); };
/** Port of lib/canonical.ts memoBody (tested equal): per ticker Ŝ:lo:hi in whole bps, or NC. */
export function memoBodyOf(call: { items: { ticker: string; shat: number | null; lo: number | null; hi: number | null }[] }): string {
  return call.items.map((it) => (it.shat === null ? `${it.ticker}:NC` : `${it.ticker}:${wholeBps(it.shat)}:${it.lo === null ? "x" : wholeBps(it.lo)}:${it.hi === null ? "x" : wholeBps(it.hi)}`)).join(",");
}

export async function sha256HexOf(buf: ArrayBuffer | Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", buf as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface Check { label: string; ok: boolean | null; detail: string }
