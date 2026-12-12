"use client";
// X1: paste a wallet address → its xStock holdings and the dollar band the desk's call implies for them. The address goes in a POST body.
import { useState } from "react";
import type { Exposure } from "../lib/exposure.ts";

interface Resp { address: string; source: { kind: "sealed" | "replay"; blockId: string; note: string }; origin: { kind: "live" | "recorded"; note: string }; exposure: Exposure }
const fmt = (x: number) => Math.abs(x).toLocaleString("en-US", { maximumFractionDigits: Math.abs(x) < 100 ? 2 : 0 });
const usd = (x: number) => `${x < 0 ? "−" : ""}$${fmt(x)}`;
const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}$${fmt(x)}`;

export default function Me({ example }: { example: string }) {
  const [addr, setAddr] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Resp | null>(null);
  async function go(a: string) {
    setBusy(true); setErr(null); setRes(null);
    try {
      const r = await fetch("/api/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: a.trim() }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setRes(j);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const e = res?.exposure;
  return (
    <div>
      <form className="me-in" onSubmit={(ev) => { ev.preventDefault(); go(addr); }}>
        <label className="sr-only" htmlFor="me-addr">Solana wallet address</label>
        <input id="me-addr" value={addr} onChange={(x) => setAddr(x.target.value)} placeholder="Paste a Solana wallet address" autoComplete="off" spellCheck={false} />
        <button className="btn" type="submit" disabled={busy || !addr.trim()}>{busy ? "Reading…" : "Read exposure"}</button>
      </form>
      <p className="caption" style={{ marginTop: 0 }}>No wallet to hand? <button type="button" className="linklike" onClick={() => { setAddr(example); go(example); }}>Try a public address that holds xStocks</button> (found on chain, not ours). Nothing is stored; the address travels in a POST body.</p>
      <div aria-live="polite">
        {err && <p className="sm-err" role="alert">{err}</p>}
        {res && e && (
          <div style={{ marginTop: 18 }}>
            <div className="strip"><b>{res.source.kind === "sealed" ? "SEALED" : "REPLAYED"}</b><span>Band from {res.source.note}.</span></div>
            <div className="strip strip-replay" style={{ marginTop: 8 }}><b>{res.origin.kind === "live" ? "LIVE" : "RECORDED"}</b><span>{res.origin.note}. Data by CoinGecko API.</span></div>
            {e.holdings.length === 0 ? (
              <p style={{ marginTop: 18 }}><b>No xStocks found in this wallet</b> among the six the desk covers (SPYx, QQQx, NVDAx, TSLAx, AAPLx, CRCLx). Nothing to price.</p>
            ) : (
              <>
                <div className="tscroll" style={{ marginTop: 18 }}>
                  <table className="t">
                    <thead><tr><th className="txt">Ticker</th><th>Balance</th><th>Value now</th><th>Desk call</th><th>Dollar band for the weekend move (80%)</th></tr></thead>
                    <tbody>{e.holdings.map((h) => (
                      <tr key={h.ticker}>
                        <td className="txt"><b>{h.ticker}</b></td>
                        <td className="data">{h.balance.toLocaleString("en-US", { maximumFractionDigits: 4 })}</td>
                        <td className="data">{usd(h.valueUsd)}</td>
                        <td className="data">{h.call === "no-call" ? "NO CALL" : `${h.shat! > 0 ? "+" : h.shat! < 0 ? "−" : ""}${Math.abs(h.shat!)} bps`}</td>
                        <td className="data">{h.loUsd === null ? (h.call === "no-call" ? "none: no call (abstained or data-gated)" : "none: not enough history for a band") : `${signed(h.loUsd)} … ${signed(h.hiUsd!)} (mid ${signed(h.midUsd!)})`}</td>
                      </tr>
                    ))}</tbody>
                    <tfoot><tr><th className="txt">All</th><td /><td className="data">{usd(e.totalValueUsd)}</td><td />
                      <td className="data">{e.totalLoUsd === null ? "—" : `${signed(e.totalLoUsd)} … ${signed(e.totalHiUsd!)}`}{e.unbandedTickers.length ? ` · ${e.unbandedTickers.join(", ")} not priced` : ""}</td></tr></tfoot>
                  </table>
                </div>
                <p className="caption">A dollar figure is value × (exp(bps/10⁴) − 1) of the call&apos;s own band: a statistic about the desk&apos;s track record, not advice and not a forecast for this wallet. The total adds the per-holding bands, the widest case (every ticker at the same edge together). A ticker with NO CALL carries no band, by design.</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
