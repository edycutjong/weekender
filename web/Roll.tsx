"use client";
// The chart recorder. One lane per ticker: the stitched hourly price from the NYSE close (F) to two hours after the outcome hour,
// drawn by a playhead. Left of the bell the pen is steel blue (the unattended hours); from the bell it re-inks vermilion.
// The colour change is tied to the real bell timestamp of that weekend: it happens when the playhead crosses it, never on a timer.
// prefers-reduced-motion: the roll is drawn complete with the change already applied.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WebItem, WebWeekend } from "./types";
import { decomposition } from "./format";

const H = 100; // lane viewBox height
const HOUR = 3600e3;
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const two = (n: number) => String(n).padStart(2, "0");
export const stamp = (ms: number) => { const d = new Date(ms); return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`; };
const wib = (ms: number) => { const d = new Date(ms + 7 * HOUR); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} WIB`; };
export const bps = (x: number | null | undefined, d = 0) => (x === null || x === undefined ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(x).toFixed(d)}`);

/** ≤ 480 px: draw the post-bell hours wider so the pen change is not a 40 px sliver on a phone. */
function useNarrow() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 480px)");
    setR(m.matches);
    const f = () => setR(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return r;
}

function usePrefersReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const f = () => setR(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return r;
}

interface Props {
  weekend: WebWeekend;
  tickers: string[];
  pools?: Record<string, { addr: string }[]>;
  autoplayMs?: number; // sweep duration on mount / weekend change
  focus?: string | null; // highlight one lane (ticker chips)
  label?: string;
  banner?: React.ReactNode;
}

export default function Roll({ weekend, tickers, pools, autoplayMs = 3600, focus = null, label, banner }: Props) {
  const F = Date.parse(weekend.F), A = Date.parse(weekend.A), open = Date.parse(weekend.open), O = Date.parse(weekend.O);
  const n = weekend.hours; // points 0..n-1, point k is the candle ending at F + k h
  const kA = (A - F) / HOUR, kBell = (open - F) / HOUR, kO = (O - F) / HOUR;
  // x scale: uniform in time, except the hours from the last point before the bell to the end, drawn 4× wider (10× at ≤ 480 px), labelled in the legend.
  const narrow = useNarrow();
  const kP = Math.ceil(kBell) - 1, STRETCH = narrow ? 10 : 4;
  const total = kP + (n - 1 - kP) * STRETCH;
  const PAD = 0.012; // keep the end dot inside the paper
  const xf = (k: number) => PAD + ((k <= kP ? k : kP + (k - kP) * STRETCH) / total) * (1 - 2 * PAD); // PAD..1-PAD
  const kOfX = (f: number) => { const u = Math.max(0, Math.min(1, (f - PAD) / (1 - 2 * PAD))) * total; return u <= kP ? u : kP + (u - kP) / STRETCH; };
  const reduced = usePrefersReducedMotion();
  const [t, setT] = useState(n - 1); // server render: complete roll (no-JS readers and crawlers see the final state)
  const [playing, setPlaying] = useState(false);
  const raf = useRef<number | null>(null);
  const svgWrap = useRef<HTMLDivElement | null>(null);

  const play = useCallback((from = 0) => {
    if (raf.current) cancelAnimationFrame(raf.current);
    const start = performance.now(), x0 = xf(from), span = 1 - x0;
    setPlaying(true);
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / (autoplayMs * span));
      const e = 1 - Math.pow(1 - p, 1.6); // ease-out: the playhead slows into the bell, where the pen changes
      setT(kOfX(x0 + e * span));
      if (p < 1) raf.current = requestAnimationFrame(step);
      else { setPlaying(false); raf.current = null; }
    };
    raf.current = requestAnimationFrame(step);
  }, [n, autoplayMs, kBell]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reduced) { setT(n - 1); return; }
    setT(0);
    const id = setTimeout(() => play(0), 250);
    return () => { clearTimeout(id); if (raf.current) cancelAnimationFrame(raf.current); };
  }, [weekend.id, reduced, n, play]);

  const stop = () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = null; setPlaying(false); };
  const scrubTo = (clientX: number) => {
    const el = svgWrap.current; if (!el) return;
    const r = el.getBoundingClientRect();
    stop();
    setT(Math.max(0, Math.min(n - 1, kOfX((clientX - r.left) / r.width))));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") { stop(); setT((v) => Math.min(n - 1, Math.floor(v) + 1)); e.preventDefault(); }
    if (e.key === "ArrowLeft") { stop(); setT((v) => Math.max(0, Math.ceil(v) - 1)); e.preventDefault(); }
    if (e.key === "End") { stop(); setT(n - 1); e.preventDefault(); }
    if (e.key === "Home") { stop(); setT(0); e.preventDefault(); }
  };

  const nowMs = F + t * HOUR;
  const phase = t < kA ? "dark" : t < kBell ? "sealed" : "bell";
  const phaseText = phase === "dark" ? "DARK HOURS · NYSE SHUT · THE PEN RUNS UNATTENDED" : phase === "sealed" ? "ANCHOR PASSED · THE CALL IS FIXED · WAITING FOR THE BELL" : "THE BELL · PEN CHANGE · READ AT 30 MIN AFTER THE OPEN";

  // x grid: day boundaries (00:00 UTC) and the four protocol markers
  const xs = (k: number) => xf(k) * 100;
  const days: { k: number; label: string }[] = [];
  for (let k = 0; k < n; k++) {
    const d = new Date(F + k * HOUR);
    // a day label stays only where it does not collide with a protocol marker
    if (d.getUTCHours() === 0 && ![0, kA, kBell].some((m) => Math.abs(xs(k) - xs(m)) < 6)) days.push({ k, label: DOW[d.getUTCDay()] });
  }
  const marks = [
    { k: 0, label: "NYSE CLOSE", cls: "mk-f" },
    { k: kA, label: "ANCHOR", short: "ANCHOR", cls: "mk-a" },
    { k: kBell, label: "BELL", cls: "mk-bell" },
    { k: kO, label: "+30 MIN", cls: "mk-o" },
  ];

  return (
    <section className="roll" aria-label={label ?? `Chart roll ${weekend.id}`}>
      {banner && <div className="roll-banner">{banner}</div>}
      <div className="roll-head">
        <div className="roll-clock" aria-live="off">
          <span className="data">{stamp(nowMs)}</span>
          <span className="muted data"> · {wib(nowMs)}</span>
        </div>
        <div className={`roll-phase ph-${phase}`}>{phaseText}</div>
        <div className="roll-ctl">
          <button type="button" className="btn btn-ghost" onClick={() => (playing ? stop() : play(t >= n - 1.01 ? 0 : t))} aria-label={playing ? "Pause the replay" : "Replay the weekend"}>
            {playing ? "❚❚ PAUSE" : t >= n - 1.01 ? "↻ REPLAY THE WEEKEND" : "▶ PLAY"}
          </button>
        </div>
      </div>

      <div className="roll-axis" aria-hidden="true">
        <div className="roll-axis-gutter" />
        <div className="roll-axis-track">
          {days.map((d) => <span key={d.k} className="ax-day" style={{ left: `${xs(d.k)}%` }}>{d.label}</span>)}
          {marks.map((m) => <span key={m.cls} className={`ax-mark ${m.cls}`} style={{ left: `${xs(m.k)}%` }}><span className="ax-long">{m.label}</span><span className="ax-short">{(m as { short?: string }).short ?? m.label}</span></span>)}
          <span className="ax-stretch" style={{ left: `${xs(kP)}%`, width: `${100 - xs(kP)}%` }} title={`from the bell, time is drawn ${STRETCH}× wider`} />
        </div>
        <div className="roll-axis-read" />
      </div>

      <div className="roll-lanes" role="group" aria-label="Six pens, one per ticker. Arrow keys move the playhead one hour.">
        {tickers.map((tk) => {
          const it = weekend.items[tk];
          if (!it) return null;
          return (
            <Lane key={tk} tk={tk} it={it} n={n} t={t} kA={kA} kBell={kBell} kO={kO} days={days} marks={marks} sol={weekend.sol}
              xf={xf} dim={focus !== null && focus !== tk} wrapRef={tk === tickers[0] ? svgWrap : undefined} primary={tk === tickers[0]} valueText={stamp(nowMs)}
              onScrub={scrubTo} onKey={onKey} pools={pools?.[tk]?.length} />
          );
        })}
      </div>

      <div className="sr-only"><table>
        <caption>{weekend.id}: per ticker, the weekend move, its SOL-explained part, the frozen rule&apos;s call and the outcome 30 minutes after the open (bps)</caption>
        <thead><tr><th>Ticker</th><th>Weekend move R</th><th>SOL-explained s</th><th>Rest</th><th>Call</th><th>Band</th><th>Outcome S</th></tr></thead>
        <tbody>
          {tickers.map((tk) => { const it = weekend.items[tk]; if (!it) return null; return (
            <tr key={tk}><td>{tk}</td><td>{bps(it.rBps, 1)}</td><td>{bps(it.sBps, 1)}</td><td>{bps(it.restBps, 1)}</td>
              <td>{it.status === "call" ? bps(it.shat, 1) : "NO CALL"}</td><td>{it.lo !== null ? `${bps(it.lo, 0)} to ${bps(it.hi, 0)}` : "—"}</td><td>{bps(it.S, 1)}</td></tr>
          ); })}
        </tbody>
      </table></div>
    </section>
  );
}

interface LaneProps {
  tk: string; it: WebItem; n: number; t: number; kA: number; kBell: number; kO: number;
  days: { k: number }[]; marks: { k: number; cls: string }[]; sol: (number | null)[];
  xf: (k: number) => number; dim: boolean; primary: boolean; valueText: string; wrapRef?: React.Ref<HTMLDivElement>; onScrub: (x: number) => void; onKey: (e: React.KeyboardEvent) => void; pools?: number;
}

function Lane({ tk, it, n, t, kA, kBell, kO, days, marks, sol, xf, dim, primary, valueText, wrapRef, onScrub, onKey, pools }: LaneProps) {
  const levelA = it.trace[it.kA] ?? 0;
  const called = it.status === "call" && it.shat !== null;
  const ghost = useMemo(() => sol.map((v, k) => (v === null || k > it.kA ? null : it.beta * v)), [sol, it]);
  const { lo, hi } = useMemo(() => {
    const vals: number[] = [];
    it.trace.forEach((v) => v !== null && vals.push(v));
    ghost.forEach((v) => v !== null && vals.push(v));
    if (called && it.lo !== null && it.hi !== null) vals.push(levelA + it.lo, levelA + it.hi);
    vals.push(levelA + it.floorBps, levelA - it.floorBps, 0);
    const mn = Math.min(...vals), mx = Math.max(...vals), pad = Math.max(8, (mx - mn) * 0.1);
    return { lo: mn - pad, hi: mx + pad };
  }, [it, ghost, called, levelA]);
  const X = (k: number) => xf(k) * 1000;
  const Y = (v: number) => H - ((v - lo) / (hi - lo)) * H;

  // path up to the playhead, split at the bell into the two pens
  const pathFor = (from: number, to: number) => {
    let d = "", pen = false;
    for (let k = Math.max(0, Math.floor(from)); k <= Math.min(n - 1, Math.ceil(to)); k++) {
      const v = it.trace[k];
      if (v === null) { pen = false; continue; }
      let x = k, y = v;
      if (k > to) { // partial last segment toward the playhead
        const pv = it.trace[k - 1];
        if (pv === null || pv === undefined) break;
        const f = to - (k - 1); x = k - 1 + f; y = pv + (v - pv) * f;
      }
      if (k < from && k + 1 <= n - 1) { // start exactly at `from`
        const nv = it.trace[k + 1];
        if (nv !== null && nv !== undefined) { const f = from - k; x = from; y = v + (nv - v) * f; }
      }
      d += `${pen ? "L" : "M"}${X(x).toFixed(1)} ${Y(y).toFixed(2)} `;
      pen = true;
    }
    return d;
  };
  const kPenChange = Math.ceil(kBell) - 1; // the last point before the bell: the hour that contains the bell is drawn in vermilion
  const blue = pathFor(0, Math.min(t, kPenChange));
  const red = t > kPenChange ? pathFor(kPenChange, t) : "";
  const ghostD = (() => { let d = "", pen = false; ghost.forEach((v, k) => { if (v === null || k > t) { pen = false; return; } d += `${pen ? "L" : "M"}${X(k).toFixed(1)} ${Y(v).toFixed(2)} `; pen = true; }); return d; })();
  const head = (() => {
    const k = Math.min(n - 1, Math.max(0, t)), k0 = Math.floor(k), v0 = it.trace[k0], v1 = it.trace[Math.min(n - 1, k0 + 1)];
    if (v0 === null) return null;
    const v = v1 === null || v1 === undefined ? v0 : v0 + (v1 - v0) * (k - k0);
    return { x: X(k), y: Y(v), v };
  })();
  const pastA = t >= kA - 1e-9, pastO = t >= kO - 1e-9;
  const moveNow = pastA ? decomposition(it.rBps, it.sBps).R : head ? head.v : null;
  const outcome = pastO ? it.S : null;
  // a replay knows its outcome: the split and the stamp are laid out from the first frame and only become visible when the
  // playhead passes the anchor / +30 min, so the lanes never change height mid-sweep (no layout shift).
  const fHit = called ? Math.sign(it.S) === Math.sign(it.shat!) : null;
  const fInBand = called && it.lo !== null && it.hi !== null ? it.S >= it.lo && it.S <= it.hi : null;

  return (
    <div className={`lane${dim ? " lane-dim" : ""}`} role="group" aria-label={`${tk}: weekend ${bps(it.rBps)} bps; ${called ? `call ${bps(it.shat)} bps` : "no call"}; open ${bps(it.S)} bps${called ? (Math.sign(it.S) === Math.sign(it.shat!) ? ", right way" : ", wrong way") : ""}`}>
      <div className="lane-id">
        <span className="tk">{tk}</span>
        {pools ? <span className="lane-sub">{pools} pools</span> : null}
      </div>
      <div className="lane-chart" ref={wrapRef} {...(primary
          ? { tabIndex: 0, role: "slider", "aria-valuemin": 0, "aria-valuemax": n - 1, "aria-valuenow": Math.round(t), "aria-valuetext": valueText,
              "aria-label": "Playhead for all six traces (arrow keys move one hour)", onKeyDown: onKey }
          : { "aria-hidden": true })}
        onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); onScrub(e.clientX); }}
        onPointerMove={(e) => { if (e.buttons) onScrub(e.clientX); }}>
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <rect x={X(kA)} y="0" width={X(kO) - X(kA)} height={H} className="zone-sealed" />
          {days.map((d) => <line key={d.k} x1={X(d.k)} x2={X(d.k)} y1="0" y2={H} className="g-day" />)}
          <line x1="0" x2="1000" y1={Y(0)} y2={Y(0)} className="g-zero" />
          {marks.map((m) => <line key={m.cls} x1={X(m.k)} x2={X(m.k)} y1="0" y2={H} className={`g-mark ${m.cls}`} />)}
          {/* the sealed forecast: band + Ŝ, or the no-call floor */}
          {pastA && called && it.lo !== null && it.hi !== null && (
            <rect x={X(kA)} width={X(kO) - X(kA)} y={Y(levelA + it.hi)} height={Math.max(0.5, Y(levelA + it.lo) - Y(levelA + it.hi))} className="band" />
          )}
          {pastA && called && <line x1={X(kA)} x2={X(kO)} y1={Y(levelA + it.shat!)} y2={Y(levelA + it.shat!)} className="shat" />}
          {pastA && !called && (
            <rect x={X(kA)} width={X(kO) - X(kA)} y={Y(levelA + it.floorBps)} height={Math.max(0.5, Y(levelA - it.floorBps) - Y(levelA + it.floorBps))} className="floor" />
          )}
          <path d={ghostD} className="ghost" />
          <path d={blue} className="pen pen-before" />
          {red && <path d={red} className="pen pen-after" />}
          <line x1={X(t)} x2={X(t)} y1="0" y2={H} className="playhead" />
        </svg>
        {pastO && <span className="o-dot" style={{ left: `${(X(kO) / 1000) * 100}%`, top: `calc(8px + ${(Y(it.trace[it.kO] ?? levelA) / H).toFixed(4)} * (100% - 16px))` }} />}
        {head && <span className={`nib ${t > kPenChange ? "nib-after" : ""}`} style={{ left: `${(head.x / 1000) * 100}%`, top: `calc(8px + ${(head.y / H).toFixed(4)} * (100% - 16px))` }} />}
      </div>
      <div className="lane-read">
        <div className="rd-row">
          <span className="rd-k">WEEKEND</span>
          <span className="data rd-v">{bps(moveNow, 0)}<small> bps</small></span>
          {(() => { const d = decomposition(it.rBps, it.sBps); return <span className={`rd-split data${pastA ? "" : " rd-ghost"}`} aria-hidden={pastA ? undefined : true}>= {bps(d.s, 0)} SOL {bps(d.rest, 0)} rest</span>; })()}
        </div>
        <div className="rd-row">
          <span className="rd-k">CALL</span>
          {!pastA ? <span className="rd-wait">at the anchor</span>
            : called ? <span className="data rd-v rd-call">{bps(it.shat, 0)}<small> bps</small> <span className="rd-band">{it.lo !== null ? `(${bps(it.lo, 0)}…${bps(it.hi, 0)})` : "(no band)"}</span></span>
              : <span className="rd-nc">NO CALL <small className="data">|{Math.abs(it.model).toFixed(0)}| &lt; floor {it.floorBps.toFixed(0)}</small></span>}
        </div>
        <div className="rd-row">
          <span className="rd-k">OPEN</span>
          {outcome === null ? <span className="rd-wait">{pastA ? "pen lifts at the bell" : ""}</span>
            : <span className="data rd-v rd-after">{bps(outcome, 0)}<small> bps</small></span>}
          <span className={`rd-stampline${pastO ? "" : " rd-ghost"}`} aria-hidden={pastO ? undefined : true}>{called
            ? <span className={`stamp stamp-sm ${fHit ? "st-hit" : "st-miss"}`}>{fHit ? "RIGHT WAY" : "WRONG WAY"}{fInBand !== null ? (fInBand ? " · IN BAND" : " · OUT OF BAND") : ""}</span>
            : <span className="stamp stamp-sm st-nc">NO CALL</span>}</span>
        </div>
      </div>
    </div>
  );
}
