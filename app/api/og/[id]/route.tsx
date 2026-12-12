// Share card (1200×630). "latest" = the coming weekend's sealed call when it exists on chain, else the latest replayed weekend.
// A replay card always says REPLAYED; only a call read from the chain says SEALED. bps only (no percentage is printed).
import { ImageResponse } from "next/og";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { latestReplay, liveCall, replayById, upcomingBlock, web, blockTimes } from "../../../../web/data";
import type { WebWeekend } from "../../../../web/types";

export const revalidate = 60;
const C = { bg: "#E3EAEB", paper: "#D6E0E2", ink: "#14201F", muted: "#55666A", before: "#1F5F8B", after: "#B53318", hit: "#2C6E49", rule: "#A9BBBE", rule2: "#7F979B" };
const font = (f: string) => readFileSync(join(process.cwd(), "web/og-fonts", f));
const sg = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(Math.round(x))}`);

function Grid() {
  const lines = [];
  for (let x = 0; x <= 1200; x += 24) lines.push(<line key={`x${x}`} x1={x} x2={x} y1={0} y2={630} stroke={x % 120 === 0 ? C.rule2 : C.rule} strokeOpacity={x % 120 === 0 ? 0.35 : 0.3} strokeWidth={1} />);
  for (let y = 0; y <= 630; y += 24) lines.push(<line key={`y${y}`} x1={0} x2={1200} y1={y} y2={y} stroke={y % 120 === 0 ? C.rule2 : C.rule} strokeOpacity={y % 120 === 0 ? 0.35 : 0.3} strokeWidth={1} />);
  return <svg width="1200" height="630" style={{ position: "absolute", left: 0, top: 0 }}>{lines}</svg>;
}

function Trace({ w, tk, width, height }: { w: WebWeekend; tk: string; width: number; height: number }) {
  const it = w.items[tk];
  const n = w.hours, kBell = (Date.parse(w.open) - Date.parse(w.F)) / 3600e3, kP = Math.ceil(kBell) - 1, S = 4, total = kP + (n - 1 - kP) * S;
  const xf = (k: number) => ((k <= kP ? k : kP + (k - kP) * S) / total) * width;
  const vals = it.trace.filter((v): v is number => v !== null);
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.12 + 5;
  const Y = (v: number) => height - ((v - lo + pad) / (hi - lo + 2 * pad)) * height;
  const seg = (a: number, b: number) => { let d = "", pen = false; for (let k = a; k <= b; k++) { const v = it.trace[k]; if (v === null) { pen = false; continue; } d += `${pen ? "L" : "M"}${xf(k).toFixed(1)} ${Y(v).toFixed(1)} `; pen = true; } return d; };
  const xA = xf(it.kA), xB = xf(kBell);
  return (
    <svg width={width} height={height}>
      <rect x={xA} y={0} width={xf(it.kO) - xA} height={height} fill={C.before} fillOpacity={0.06} />
      <line x1={xA} x2={xA} y1={0} y2={height} stroke={C.before} strokeWidth={2} />
      <line x1={xB} x2={xB} y1={0} y2={height} stroke={C.after} strokeWidth={2} />
      <path d={seg(0, kP)} fill="none" stroke={C.before} strokeWidth={4} strokeLinejoin="round" />
      <path d={seg(kP, n - 1)} fill="none" stroke={C.after} strokeWidth={5} strokeLinejoin="round" />
      <circle cx={xf(it.kO)} cy={Y(it.trace[it.kO] ?? 0)} r={9} fill={C.after} stroke={C.bg} strokeWidth={3} />
    </svg>
  );
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fonts = [
    { name: "BS", data: font("bigshoulders-800.ttf"), weight: 800 as const },
    { name: "BS", data: font("bigshoulders-600.ttf"), weight: 600 as const },
    { name: "Mono", data: font("plexmono-500.ttf"), weight: 500 as const },
    { name: "Sans", data: font("plexsans-500.ttf"), weight: 500 as const },
  ];
  const blockId = id === "latest" ? upcomingBlock() : id;
  const live = /^\d{4}-W\d{2}$/.test(blockId) && !replayById(blockId) ? (await liveCall(blockId)).call : null;
  const head = (left: string) => (
    <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "14px 40px", background: C.paper, borderBottom: `2px solid ${C.ink}`, fontFamily: "Mono", fontSize: 19, color: C.muted, letterSpacing: 0 }}>
      <span>{left}</span><span style={{ color: C.ink }}>Data by CoinGecko API</span>
    </div>
  );

  if (live) {
    const t = blockTimes(blockId);
    return new ImageResponse(
      <div style={{ width: 1200, height: 630, display: "flex", flexDirection: "column", background: C.bg, color: C.ink, position: "relative", fontFamily: "Sans" }}>
        <Grid />
        {head(`WEEKEND DESK · ${blockId} · SEALED ON SOLANA MAINNET`)}
        <div style={{ display: "flex", flexDirection: "column", padding: "26px 40px 0" }}>
          <div style={{ display: "flex", fontFamily: "BS", fontWeight: 800, fontSize: 70, lineHeight: 1, textTransform: "uppercase" }}>The call for Mon {t.open.slice(8, 10)} Dec</div>
          <div style={{ display: "flex", fontFamily: "BS", fontWeight: 800, fontSize: 44, color: C.after, marginTop: 6 }}>BELL {t.open.slice(11, 16)} UTC</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", padding: "18px 40px", gap: 14 }}>
          {live.items.map((it) => (
            <div key={it.ticker} style={{ display: "flex", flexDirection: "column", width: 364, padding: "10px 16px", border: `2px solid ${C.ink}`, background: "#EDF2F3" }}>
              <span style={{ fontFamily: "BS", fontWeight: 800, fontSize: 36 }}>{it.ticker}</span>
              <span style={{ fontFamily: "Mono", fontSize: 28, color: it.nc ? C.muted : C.before }}>{it.nc ? "NO CALL" : `${sg(it.shat)} bps (${sg(it.lo)}…${sg(it.hi)})`}</span>
            </div>
          ))}
        </div>
        <div style={{ position: "absolute", right: 46, top: 96, display: "flex", border: `5px solid ${C.before}`, color: C.before, padding: "6px 18px 2px", fontFamily: "BS", fontWeight: 800, fontSize: 46, transform: "rotate(-3deg)", letterSpacing: 3 }}>SEALED {live.sha256.slice(0, 8)}</div>
      </div>,
      { width: 1200, height: 630, fonts },
    );
  }

  const w = id === "latest" ? latestReplay() : replayById(blockId);
  if (!w) return new Response("unknown card", { status: 404 });
  const tk = web.tickers.reduce((a, b) => (Math.abs(w.items[b]?.rBps ?? 0) > Math.abs(w.items[a]?.rBps ?? 0) ? b : a));
  const it = w.items[tk];
  return new ImageResponse(
    <div style={{ width: 1200, height: 630, display: "flex", flexDirection: "column", background: C.bg, color: C.ink, position: "relative", fontFamily: "Sans" }}>
      <Grid />
      {head(`WEEKEND DESK · ${w.id} · REPLAYED BY THE FROZEN RULE`)}
      <div style={{ display: "flex", flexDirection: "column", padding: "24px 40px 0" }}>
        <div style={{ display: "flex", fontFamily: "BS", fontWeight: 600, fontSize: 30, color: C.muted, letterSpacing: 2 }}>{tk} WEEKEND MOVE, NYSE CLOSE → SUNDAY 22:00 UTC</div>
        <div style={{ display: "flex", alignItems: "baseline", fontFamily: "Mono", fontSize: 64, marginTop: 6 }}>
          <span>{sg(it.rBps)}</span><span style={{ fontSize: 30, color: C.muted, margin: "0 14px 0 8px" }}>bps =</span>
          <span style={{ color: C.muted }}>{sg(it.sBps)}</span><span style={{ fontSize: 26, color: C.muted, margin: "0 14px 0 8px" }}>SOL-explained +</span>
          <span>{sg(it.restBps)}</span><span style={{ fontSize: 26, color: C.muted, marginLeft: 8 }}>rest</span>
        </div>
      </div>
      <div style={{ display: "flex", padding: "14px 40px 0" }}><Trace w={w} tk={tk} width={1120} height={300} /></div>
      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 40px", fontFamily: "BS", fontWeight: 600, fontSize: 26, letterSpacing: 2 }}>
        <span style={{ color: C.before }}>STEEL PEN · THE UNATTENDED HOURS</span>
        <span style={{ color: C.after }}>VERMILION PEN · FROM THE BELL: {sg(it.S)} BPS</span>
      </div>
      <div style={{ position: "absolute", right: 46, top: 84, display: "flex", border: `5px dashed ${C.muted}`, color: C.muted, padding: "6px 18px 2px", fontFamily: "BS", fontWeight: 800, fontSize: 40, transform: "rotate(-3deg)", letterSpacing: 3 }}>
        {it.status === "call" ? `REPLAY · CALL ${sg(it.shat)}` : "REPLAY · NO CALL"}
      </div>
    </div>,
    { width: 1200, height: 630, fonts },
  );
}
