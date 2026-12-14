"use client";
// On-view motion for /pitch and /judge. The server markup is always the FINAL state (no-JS readers, print, crawlers and
// prefers-reduced-motion see it as is). On mount, an element that is not on screen yet is "armed" (its pre-state) and plays when
// it scrolls (or a slide swipes) into view; an element already on screen is left alone, so nothing flashes. Printing finishes everything.
import { useEffect, useRef, useState } from "react";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function onScreen(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.top < innerHeight && r.bottom > 0 && r.left < innerWidth - 1 && r.right > 1;
}
/** Arms an element when it is off screen and calls `play` once when ≥ `threshold` of it is visible. */
function useOnView(ref: React.RefObject<Element | null>, arm: () => void, play: () => void, finish: () => void, threshold = 0.35) {
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || onScreen(el)) return;
    arm();
    let done = false;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !done) { done = true; io.disconnect(); play(); } }, { threshold });
    io.observe(el);
    const pr = () => { if (!done) { done = true; io.disconnect(); finish(); } };
    window.addEventListener("beforeprint", pr);
    return () => { io.disconnect(); window.removeEventListener("beforeprint", pr); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A number that counts up from 0 the first time it is seen. `text` is the final string exactly as printed. */
export function CountUp({ value, decimals = 0, text, className }: { value: number; decimals?: number; text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // the animated value reuses the final string's shape: same prefix/suffix and grouping, only the digits move
  const m = text.match(/^(\D*?)([\d,]+(?:\.\d+)?)(.*)$/);
  const fmt = (v: number) => {
    if (!m) return text;
    const n = v.toFixed(decimals);
    const [i, d] = n.split(".");
    const grouped = m[2].includes(",") ? Number(i).toLocaleString("en-US") : i;
    return `${m[1]}${grouped}${d !== undefined ? `.${d}` : ""}${m[3]}`;
  };
  useOnView(ref,
    () => { if (ref.current) ref.current.textContent = fmt(0); },
    () => {
      const el = ref.current; if (!el) return;
      const t0 = performance.now(), D = 1200, target = Math.abs(value);
      const step = (t: number) => {
        const p = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - p, 3);
        el.textContent = p < 1 ? fmt(target * e) : text;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    () => { if (ref.current) ref.current.textContent = text; }, 0.6);
  return <span ref={ref} className={className} style={{ display: "inline-block", minWidth: `${text.length * 0.5}em` }}>{text}</span>;
}

/** A wrapper whose `data-on` attribute drives CSS pre/post states (draw-on traces, stamps, staggered rows). */
export function Reveal({ as: Tag = "div", className, children, threshold = 0.35, ...rest }: { as?: "div" | "section" | "figure" | "ol" | "ul"; className?: string; children: React.ReactNode; threshold?: number } & Record<string, unknown>) {
  const ref = useRef<HTMLElement>(null);
  const set = (k: string) => { if (ref.current) ref.current.setAttribute(k, ""); };
  useOnView(ref, () => set("data-arm"), () => requestAnimationFrame(() => set("data-on")), () => set("data-on"), threshold);
  const T = Tag as React.ElementType;
  return <T ref={ref} className={className} {...rest}>{children}</T>;
}

/** Remounts its children the first time they come on screen, so a component that autoplays on mount (the Roll) plays in view. */
export function PlayOnView({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useOnView(ref, () => {}, () => setK(1), () => {}, 0.5);
  return <div ref={ref} className={className}><div key={k}>{children}</div></div>;
}

export interface TermLine { cmd?: string; out?: string; tone?: "pass" | "fail" | "dim" | "hash" }
/** A terminal that types its commands and prints its (real, committed) output the first time it is seen. */
export function Terminal({ title, lines, className }: { title: string; lines: TermLine[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const CH = 14, PAUSE = 260, OUT = 110;
  const sched: { start: number; len: number; cmd: boolean }[] = [];
  let t = 0;
  for (const l of lines) {
    if (l.cmd !== undefined) { t += PAUSE; sched.push({ start: t, len: l.cmd.length, cmd: true }); t += l.cmd.length * CH; }
    else { t += OUT; sched.push({ start: t, len: (l.out ?? "").length, cmd: false }); }
  }
  const total = t + 200;
  const [e, setE] = useState<number>(Infinity); // Infinity = everything shown (server, no-JS, reduced motion)
  useOnView(ref, () => setE(0), () => {
    const t0 = performance.now();
    const step = (now: number) => { const x = now - t0; setE(x >= total ? Infinity : x); if (x < total) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }, () => setE(Infinity), 0.45);
  const shown = (i: number) => {
    const s = sched[i];
    if (e === Infinity) return s.len;
    if (e < s.start) return 0;
    return s.cmd ? Math.min(s.len, Math.floor((e - s.start) / CH)) : s.len;
  };
  const active = e === Infinity ? -1 : sched.findIndex((s, i) => shown(i) < s.len || (i === sched.length - 1));
  return (
    <div ref={ref} className={`tm ${className ?? ""}`}>
      <div className="tm-bar"><span className="tm-dots" aria-hidden="true"><i /><i /><i /></span><span className="tm-title">{title}</span></div>
      <pre className="tm-body" tabIndex={0} role="region" aria-label={`${title}: commands and their committed output`}>
        {lines.map((l, i) => {
          const full = l.cmd ?? l.out ?? "";
          const n = shown(i);
          return (
            <span key={i} className={`tm-line ${l.cmd !== undefined ? "tm-cmd" : `tm-out tm-${l.tone ?? "plain"}`}`}>
              {l.cmd !== undefined && <span className="tm-ps" aria-hidden="true">$ </span>}
              <span>{full.slice(0, n)}</span>
              {n < full.length && <span className="tm-rest" aria-hidden="true">{full.slice(n)}</span>}
              {i === active && <span className="tm-caret" aria-hidden="true" />}
              {"\n"}
            </span>
          );
        })}
      </pre>
    </div>
  );
}
