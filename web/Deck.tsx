"use client";
// The /pitch controller. The slides are a horizontal scroll-snap track (CSS, `@media screen and (scripting: enabled)`), so a swipe or a
// trackpad works with no script at all; this adds ← / → / space / PageUp / PageDown / Home / End, the mouse wheel, ?s=N deep links,
// the counter, the progress pen and `inert` on the slides that are not on screen. No JS or print: the same markup is a long page.
import { useCallback, useEffect, useRef, useState } from "react";

export default function Deck({ titles, bellAt, scored, children }: { titles: string[]; bellAt: number; scored: boolean; children: React.ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const n = titles.length;
  const reduced = useRef(false);

  const slides = () => Array.from(track.current?.querySelectorAll<HTMLElement>(":scope > .pk-slide") ?? []);
  const go = useCallback((k: number, smooth = true) => {
    const el = track.current; if (!el) return;
    const to = Math.max(0, Math.min(n - 1, k));
    el.scrollTo({ left: to * el.clientWidth, behavior: smooth && !reduced.current ? "smooth" : "auto" });
  }, [n]);

  // which slide is on screen: from the scroll position, so a swipe, a key and a deep link all land in the same place
  useEffect(() => {
    const el = track.current; if (!el) return;
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const sync = () => {
      raf = 0;
      if (!el.clientWidth) return;
      const k = Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / el.clientWidth)));
      setI(k);
      slides().forEach((s, j) => { s.toggleAttribute("inert", j !== k && getComputedStyle(el).overflowX !== "visible"); s.classList.toggle("is-on", j === k); });
      const url = new URL(window.location.href);
      if (url.searchParams.get("s") !== String(k + 1)) { url.searchParams.set("s", String(k + 1)); history.replaceState(history.state, "", url); }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(sync); };
    el.addEventListener("scroll", onScroll, { passive: true });
    // deep link: ?s=N (1-based); also #sN anchors
    const q = Number(new URLSearchParams(window.location.search).get("s")) || Number((window.location.hash.match(/^#s(\d+)$/) ?? [])[1]) || 1;
    if (q > 1) go(q - 1, false);
    sync();
    const onResize = () => { const k = Math.round(el.scrollLeft / (el.clientWidth || 1)); go(k, false); };
    window.addEventListener("resize", onResize);
    return () => { el.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onResize); if (raf) cancelAnimationFrame(raf); };
  }, [n, go]);

  // keyboard (ignored inside form fields, with modifiers, or when a component already handled the key, e.g. the Roll's own ←/→)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const el = track.current; if (!el || getComputedStyle(el).overflowX === "visible") return; // long-page mode: let the page scroll
      const k = Math.round(el.scrollLeft / (el.clientWidth || 1));
      let to: number | null = null;
      if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !e.shiftKey)) to = k + 1;
      else if (e.key === "ArrowLeft" || e.key === "PageUp" || (e.key === " " && e.shiftKey)) to = k - 1;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = n - 1;
      if (to === null) return;
      if (e.key === " " && t && /^(BUTTON|A|SUMMARY)$/.test(t.tagName)) return; // space activates the focused control
      e.preventDefault();
      go(to);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [n, go]);

  // a vertical wheel turns the page once per gesture, unless the slide itself still has room to scroll that way (phones, short windows)
  useEffect(() => {
    const el = track.current; if (!el) return;
    let lock = 0;
    const onWheel = (e: WheelEvent) => {
      if (getComputedStyle(el).overflowX === "visible") return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || Math.abs(e.deltaY) < 8) return;
      const k = Math.round(el.scrollLeft / (el.clientWidth || 1));
      const s = slides()[k];
      if (s && s.scrollHeight > s.clientHeight + 2) {
        const atTop = s.scrollTop <= 0, atEnd = s.scrollTop + s.clientHeight >= s.scrollHeight - 2;
        if ((e.deltaY > 0 && !atEnd) || (e.deltaY < 0 && !atTop)) return;
      }
      e.preventDefault();
      const now = performance.now();
      if (now < lock) return;
      lock = now + 750;
      go(k + (e.deltaY > 0 ? 1 : -1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [go]);

  const two = (x: number) => String(x).padStart(2, "0");
  const pos = n > 1 ? i / (n - 1) : 1;
  const bellPos = n > 1 ? bellAt / (n - 1) : 1;
  return (
    <div className="pk-deck" data-slide={i + 1}>
      <div className="pk-track" ref={track}>{children}</div>
      <nav className="pk-chrome" aria-label="Pitch deck controls">
        <button type="button" className="pk-btn" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous slide">←</button>
        <div className="pk-pen" aria-hidden="true">
          <span className="pk-pen-line pk-pen-before" style={{ width: `${Math.min(pos, bellPos) * 100}%` }} />
          {/* the pen re-inks vermilion past the bell only once the live call is scored (design rule: never for show) */}
          {pos > bellPos && <span className={`pk-pen-line ${scored ? "pk-pen-after" : "pk-pen-pending"}`} style={{ left: `${bellPos * 100}%`, width: `${(pos - bellPos) * 100}%` }} />}
          <span className="pk-pen-bell" style={{ left: `${bellPos * 100}%` }}>BELL{scored ? null : <span className="pk-pen-x"> · not scored yet</span>}</span>
          <span className={`pk-pen-tip ${pos > bellPos && scored ? "is-after" : ""}`} style={{ left: `${pos * 100}%` }} />
          {titles.map((t, j) => <span key={j} className="pk-pen-tick" style={{ left: `${(n > 1 ? j / (n - 1) : 0) * 100}%` }} />)}
        </div>
        <span className="pk-count data" aria-hidden="true">{two(i + 1)} / {two(n)}</span>
        <button type="button" className="pk-btn" onClick={() => go(i + 1)} disabled={i === n - 1} aria-label="Next slide">→</button>
      </nav>
      <p className="sr-only" aria-live="polite">Slide {i + 1} of {n}: {titles[i]}</p>
    </div>
  );
}
