// Moved verbatim from app/page.tsx so /pitch can draw the same trace; `className` and `pathLength` (for a draw-on animation) are optional.
import { fmtBps } from "./data";
import type { WebWeekend } from "./types";

/** The front ticker's trace in miniature: steel pen to the bell, vermilion after, post-bell hours 4× wider (same scale as the roll). */
export default function MiniTrace({ w, tk, className = "mini-trace", pathLength }: { w: WebWeekend; tk: string; className?: string; pathLength?: number }) {
  const it = w.items[tk];
  const W = 600, H = 96, n = w.hours, kBell = (Date.parse(w.open) - Date.parse(w.F)) / 3600e3, kP = Math.ceil(kBell) - 1, total = kP + (n - 1 - kP) * 4;
  const X = (k: number) => 6 + ((k <= kP ? k : kP + (k - kP) * 4) / total) * (W - 12);
  const vals = [...it.trace.filter((v): v is number => v !== null), 0];
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.08 + 5;
  const Y = (v: number) => H - ((v - lo + pad) / (hi - lo + 2 * pad)) * H;
  const seg = (a: number, b: number) => { let d = "", pen = false; for (let k = a; k <= b; k++) { const v = it.trace[k]; if (v === null) { pen = false; continue; } d += `${pen ? "L" : "M"}${X(k).toFixed(1)} ${Y(v).toFixed(1)} `; pen = true; } return d; };
  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${tk} ${w.id}: ${fmtBps(it.rBps, 0)} bps while the NYSE was shut, then ${fmtBps(it.S, 0)} bps from the anchor to 30 min after the open`}>
      <line x1="0" x2={W} y1={Y(0)} y2={Y(0)} className="mt-zero" />
      <rect x={X(it.kA)} y="0" width={X(it.kO) - X(it.kA)} height={H} className="mt-zone" />
      <line x1={X(kBell)} x2={X(kBell)} y1="0" y2={H} className="mt-bell" />
      <path d={seg(0, kP)} className="mt-before" pathLength={pathLength} />
      <path d={seg(kP, n - 1)} className="mt-after" pathLength={pathLength} />
    </svg>
  );
}
