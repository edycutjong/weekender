"use client";
// /weekends: one tick per evaluated weekend; ticker chips; two jump chips chosen by rule (lib/featured.ts). Moving either redraws the
// traces, the band, s, Ŝ, S and the baselines' errors from the frozen rule's own numbers (data/backtest.json via data/web/weekends.json).
import { useEffect, useMemo, useRef, useState } from "react";
import Roll, { bps } from "./Roll";
import type { WebData } from "./types";
import { decomposition } from "./format";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dshort = (iso: string) => { const d = new Date(iso); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };

type Excl = Record<string, { tickerWeekends: number; evaluated: number; "pre-data": number; "warm-up": number; "data-quality": number; "outcome-unavailable": number }>;
export default function Replay({ data, initial, exclusions }: { data: Pick<WebData, "weekends" | "tickers" | "featured" | "pools">; initial?: string; exclusions: Excl }) {
  const W = data.weekends;
  const [idx, setIdx] = useState(() => { const i = W.findIndex((w) => w.id === initial); return i >= 0 ? i : W.length - 1; });
  const [focus, setFocus] = useState<string | null>(null);
  const w = W[idx];
  useEffect(() => { const u = new URL(window.location.href); u.searchParams.set("w", w.id); if (focus) u.searchParams.set("t", focus); else u.searchParams.delete("t"); window.history.replaceState(null, "", u); }, [w.id, focus]);
  const jump = (block: string, ticker: string) => { const i = W.findIndex((x) => x.id === block); if (i >= 0) { setIdx(i); setFocus(ticker); } };
  const feat = new Set([data.featured.largestSol?.block, data.featured.largestError?.block]);
  const tickRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (i: number, focus = false) => { const j = Math.max(0, Math.min(W.length - 1, i)); setIdx(j); if (focus) tickRefs.current[j]?.focus(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") { go(idx + 1, true); e.preventDefault(); }
    if (e.key === "ArrowLeft") { go(idx - 1, true); e.preventDefault(); }
    if (e.key === "Home") { go(0, true); e.preventDefault(); }
    if (e.key === "End") { go(W.length - 1, true); e.preventDefault(); }
  };
  const rows = useMemo(() => data.tickers.map((t) => ({ t, it: w.items[t] })).filter((r) => r.it), [w, data.tickers]);
  const sumErr = (k: "model" | "b0" | "b1" | "b2") => rows.reduce((s, r) => s + r.it.err[k], 0) / rows.length;
  const best = (["model", "b0", "b1", "b2"] as const).reduce((a, b) => (sumErr(b) < sumErr(a) ? b : a));

  return (
    <>
      <div className="scrub">
        <div className="scrub-top">
          <div className="scrub-title" aria-live="polite">{w.id} <span className="muted" style={{ fontSize: "0.5em" }}>· Fri {dshort(w.F)} → {w.holidayMonday ? "Tue" : "Mon"} {dshort(w.open)}{w.holidayMonday ? " (Monday holiday)" : ""} · {w.season === "EDT" ? "US daylight time" : "US standard time"}</span></div>
          <span className="scrub-nav">
            <button type="button" className="btn btn-ghost" onClick={() => go(idx - 1)} disabled={idx === 0} aria-label="Earlier weekend">◀ Earlier</button>
            <span className="caption">{idx + 1} of {W.length}</span>
            <button type="button" className="btn btn-ghost" onClick={() => go(idx + 1)} disabled={idx === W.length - 1} aria-label="Later weekend">Later ▶</button>
          </span>
        </div>
        <div className="ticks" role="group" aria-label="Evaluated weekends (arrow keys move between weekends)" onKeyDown={onKey}>
          {W.map((x, i) => {
            const mag = Math.max(...data.tickers.map((t) => Math.abs(x.items[t]?.S ?? 0)));
            return (
              <button key={x.id} ref={(el) => { tickRefs.current[i] = el; }} tabIndex={i === idx ? 0 : -1} type="button" className={`tick${feat.has(x.id) ? " t-feat" : ""}`} aria-pressed={i === idx} aria-label={`${x.id}, largest outcome ${mag.toFixed(0)} bps`}
                title={`${x.id} · largest |S| ${mag.toFixed(0)} bps`} style={{ height: `${Math.min(100, 22 + Math.sqrt(mag) * 2.2)}%` }} onClick={() => setIdx(i)} />
            );
          })}
        </div>
        <div className="scrub-axis"><span>{W[0].id}</span><span>bar height = the weekend&apos;s largest |open snap| · red dot = a rule-picked weekend</span><span>{W.at(-1)!.id}</span></div>
        <div className="chips" role="group" aria-label="Tickers">
          <button type="button" className="chip" aria-pressed={focus === null} onClick={() => setFocus(null)}>All six</button>
          {data.tickers.map((t) => <button key={t} type="button" className="chip" style={{ textTransform: "none" }} aria-pressed={focus === t} onClick={() => setFocus(focus === t ? null : t)}>{t}</button>)}
        </div>
        <div className="chips">
          {data.featured.largestSol && <button type="button" className="chip chip-jump" onClick={() => jump(data.featured.largestSol!.block, data.featured.largestSol!.ticker)}>Largest SOL-explained move · {data.featured.largestSol.block} {data.featured.largestSol.ticker} {bps(data.featured.largestSol.value, 0)} bps</button>}
          {data.featured.largestError && <button type="button" className="chip chip-jump" onClick={() => jump(data.featured.largestError!.block, data.featured.largestError!.ticker)}>Largest model error · {data.featured.largestError.block} {data.featured.largestError.ticker} {bps(data.featured.largestError.value, 0)} bps</button>}
          <span className="caption">chosen by rule on inputs/outcomes stated here, not by hand: {data.featured.rule}</span>
        </div>
      </div>

      <Roll weekend={w} tickers={data.tickers} pools={data.pools} focus={focus} autoplayMs={2600} label={`Chart roll ${w.id}, replayed`}
        banner={<><span className="stamp stamp-sm st-replay">Replayed by the frozen rule — not sealed at the time</span><span className="caption">what rule v1 computes from rows ending at {w.id}&apos;s anchor; none of these was on chain before its open</span></>} />

      <section className="sheet" style={{ marginTop: 18 }} aria-label="This weekend against the baselines">
        <div className="sheet-h"><h2 style={{ fontSize: 30 }}>{w.id} against the baselines</h2><span className="note">error = |outcome − forecast| in bps · NO CALL counts as 0</span></div>
        <div className="tscroll">
          <table className="t">
            <thead><tr><th>Ticker</th><th>Weekend R</th><th>SOL s</th><th>Rest</th><th>Rule</th><th>Outcome S</th><th>Rule err</th><th>No move</th><th>Back to Fri</th><th>Unsplit</th></tr></thead>
            <tbody>
              {rows.map(({ t, it }) => (
                <tr key={t} style={{ opacity: focus && focus !== t ? 0.4 : 1 }}>
                  <td><b>{t}</b></td>{(() => { const d = decomposition(it.rBps, it.sBps); return <><td className="data">{bps(d.R, 0)}</td><td className="data">{bps(d.s, 0)}</td><td className="data">{bps(d.rest, 0)}</td></>; })()}
                  <td className="data">{it.status === "call" ? bps(it.shat, 0) : "NO CALL"}</td><td className="data" style={{ color: "var(--after)" }}>{bps(it.S, 0)}</td>
                  <td className="data">{it.err.model.toFixed(0)}</td><td className="data">{it.err.b0.toFixed(0)}</td><td className="data">{it.err.b1.toFixed(0)}</td><td className="data">{it.err.b2.toFixed(0)}</td>
                </tr>
              ))}
              <tr><td><b>Mean</b></td><td colSpan={5} className="caption">lowest mean error this weekend: <b>{best === "model" ? "the rule" : best === "b0" ? "no move" : best === "b1" ? "back to Friday" : "unsplit"}</b></td>
                {(["model", "b0", "b1", "b2"] as const).map((k) => <td key={k} className="data" style={{ fontWeight: k === best ? 700 : 400 }}>{sumErr(k).toFixed(0)}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <details style={{ marginTop: 14 }}>
          <summary className="display" style={{ cursor: "pointer", fontSize: 20, minHeight: 44, display: "flex", alignItems: "center" }}>Weekends dropped, and why</summary>
          <div className="tscroll"><table className="t">
            <thead><tr><th>Ticker</th><th>Weekends since launch</th><th>Evaluated</th><th>Before its pools had data</th><th>Warm-up (not enough history yet)</th><th>Failed a data-quality gate</th><th>No clean outcome hour</th></tr></thead>
            <tbody>{data.tickers.map((t) => { const e = exclusions[t]; return e ? <tr key={t}><td><b>{t}</b></td><td className="data">{e.tickerWeekends}</td><td className="data">{e.evaluated}</td><td className="data">{e["pre-data"]}</td><td className="data">{e["warm-up"]}</td><td className="data">{e["data-quality"]}</td><td className="data">{e["outcome-unavailable"]}</td></tr> : null; })}</tbody>
          </table></div>
          <p className="caption">Warm-up weekends are not quality exclusions: the rule needs 80 earlier 6-hour windows and 13 earlier weekends before its first call. Full detail on <a href="/method#m-exc">/method</a>.</p>
        </details>
        <p className="caption">Fit on this weekend&apos;s call (from earlier weekends only): â = {w.fit.ahat.toFixed(3)}, ĉ = {w.fit.chat.toFixed(3)}, b̂₂ = {w.fit.b2hat.toFixed(3)}. Baselines: no move (S = 0), back to Friday (S = −R), unsplit (S = b̂₂ × R).</p>
      </section>
    </>
  );
}
