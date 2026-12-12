// Share card (1200×630). "latest" = the coming weekend's sealed call when it exists on chain, else the latest replayed weekend.
// A replay card always says REPLAYED; only a call read from the chain says SEALED. bps are log-return bps (RULE.md); a % beside them is exp(bps/1e4) − 1.
import { ImageResponse } from "next/og";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { frontReplay, liveCall, replayById, upcomingBlock, web, blockTimes } from "../../../../web/data";
import { decomposition } from "../../../../web/format";
import type { WebWeekend } from "../../../../web/types";

export const revalidate = 60;
const C = { bg: "#E3EAEB", paper: "#D6E0E2", ink: "#14201F", muted: "#55666A", before: "#1F5F8B", after: "#B53318", hit: "#2C6E49", rule: "#A9BBBE", rule2: "#7F979B" };
const font = (f: string) => readFileSync(join(process.cwd(), "web/og-fonts", f));
// the brand mark (same geometry as app/icon.svg; hexes resolved because an <img> data URI has no CSS variables)
const MARK = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect x="20" y="20" width="472" height="472" rx="108" fill="#E3EAEB" stroke="#14201F" stroke-width="24"/><line x1="118" x2="118" y1="44" y2="468" stroke="#A9BBBE" stroke-width="6"/><line x1="196" x2="196" y1="44" y2="468" stroke="#A9BBBE" stroke-width="6"/><line x1="44" x2="468" y1="140" y2="140" stroke="#A9BBBE" stroke-width="6"/><line x1="44" x2="468" y1="400" y2="400" stroke="#A9BBBE" stroke-width="6"/><line x1="262" x2="262" y1="72" y2="440" stroke="#B53318" stroke-width="12" stroke-linecap="round"/><path d="M58 318 L96 290 L130 308 L166 276 L200 290 L236 262 L262 270" fill="none" stroke="#1F5F8B" stroke-width="40" stroke-linejoin="round" stroke-linecap="round"/><path d="M262 270 L292 238 L330 238" fill="none" stroke="#B53318" stroke-width="40" stroke-linejoin="round" stroke-linecap="round"/><line x1="374" x2="374" y1="44" y2="468" stroke="#14201F" stroke-width="14"/><rect x="318" y="150" width="112" height="176" rx="24" fill="#14201F"/><circle cx="374" cy="238" r="30" fill="#B53318" stroke="#E3EAEB" stroke-width="10"/></svg>').toString("base64")}`;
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
  const L = 0, Rm = 24; // small right margin; the svg gets an explicit viewBox so the html labels share its coordinates
  const xf = (k: number) => L + ((k <= kP ? k : kP + (k - kP) * S) / total) * (width - L - Rm);
  const tA = it.trace[it.kA] ?? 0, tO = it.trace[it.kO] ?? 0;
  const callLevel = it.status === "call" && it.shat !== null ? tA + it.shat : null; // log bps add: level vs Friday = A level + Ŝ
  const vals = [...it.trace.filter((v): v is number => v !== null), 0, ...(callLevel === null ? [] : [callLevel])];
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.1 + 5;
  const Y = (v: number) => height - ((v - lo + pad) / (hi - lo + 2 * pad)) * height;
  const seg = (a: number, b: number) => { let d = "", pen = false; for (let k = a; k <= b; k++) { const v = it.trace[k]; if (v === null) { pen = false; continue; } d += `${pen ? "L" : "M"}${xf(k).toFixed(1)} ${Y(v).toFixed(1)} `; pen = true; } return d; };
  const xA = xf(it.kA), xB = xf(kBell), xO = xf(it.kO);
  const pB = it.trace[kP], nB = it.trace[kP + 1];
  const bellV = pB !== null && pB !== undefined && nB !== null && nB !== undefined ? pB + (kBell - kP) * (nB - pB) : null; // where the drawn segment crosses the bell
  const blueD = bellV === null ? seg(0, kP) : `${seg(0, kP)}L${xB.toFixed(1)} ${Y(bellV).toFixed(1)}`;
  const redD = bellV === null ? seg(kP, n - 1) : `M${xB.toFixed(1)} ${Y(bellV).toFixed(1)} ${seg(kP + 1, n - 1).replace(/^M/, "L")}`;
  return (
    <div style={{ display: "flex", position: "relative", width, height }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <rect x={xA} y={0} width={xO - xA} height={height} fill={C.before} fillOpacity={0.06} />
        <line x1={0} x2={width - Rm + 10} y1={Y(0)} y2={Y(0)} stroke={C.ink} strokeWidth={1.5} strokeDasharray="3 5" />
        <line x1={xA} x2={xA} y1={0} y2={height} stroke={C.before} strokeWidth={2} />
        <line x1={xB} x2={xB} y1={0} y2={height} stroke={C.after} strokeWidth={2} />
        {callLevel !== null && <line x1={xA} x2={xO + 10} y1={Y(callLevel)} y2={Y(callLevel)} stroke={C.before} strokeWidth={3} strokeDasharray="10 6" />}
        <path d={blueD} fill="none" stroke={C.before} strokeWidth={4} strokeLinejoin="round" />
        <path d={redD} fill="none" stroke={C.after} strokeWidth={5} strokeLinejoin="round" />
        <circle cx={xO} cy={Y(tO)} r={9} fill={C.after} stroke={C.bg} strokeWidth={3} />
      </svg>
      <div style={{ position: "absolute", left: 4, top: Y(0) + 4, display: "flex", padding: "0 4px", background: C.bg, fontFamily: "Mono", fontSize: 19, color: C.ink }}>FRIDAY CLOSE = 0</div>
      {callLevel !== null && <div style={{ position: "absolute", left: xA + 8, top: Y(callLevel) + 5, display: "flex", padding: "0 4px", background: C.bg, fontFamily: "Mono", fontSize: 19, color: C.before }}>CALL {sg(it.shat)} from Sun</div>}
    </div>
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
    <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: "20px 40px 12px", background: C.paper, borderBottom: `2px solid ${C.ink}`, fontFamily: "Mono", fontSize: 19, color: C.muted, letterSpacing: 0 }}>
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

  const w = id === "latest" ? frontReplay().weekend : replayById(blockId);
  if (!w) return new Response("unknown card", { status: 404 });
  // the ticker with the largest open snap among the calls made (else among all six): the row a stranger would ask about
  const pool = web.tickers.filter((t) => w.items[t]?.status === "call");
  const tk = (pool.length ? pool : web.tickers).reduce((a, b) => (Math.abs(w.items[b]?.S ?? 0) > Math.abs(w.items[a]?.S ?? 0) ? b : a));
  const it = w.items[tk];
  const d = decomposition(it.rBps, it.sBps);
  const S = Math.round(it.S);
  const called = it.status === "call" && it.shat !== null;
  const hit = called ? Math.sign(it.S) === Math.sign(it.shat!) : null;
  const tot = Math.abs(d.s) + Math.abs(d.rest) || 1;
  const inBand = called && it.lo !== null && it.hi !== null ? it.S >= it.lo && it.S <= it.hi : null; // same test as lib/score.ts
  const coin = it.coinSnapBps !== null && it.coinSnapBps !== undefined ? Math.round(it.coinSnapBps) : null;
  // share of the Sun→15:00 move already printed at the last whole hour before the bell (a measured knot)
  const kPw = Math.ceil((Date.parse(w.open) - Date.parse(w.F)) / 3600e3) - 1;
  const tAw = it.trace[it.kA], tPw = it.trace[kPw], tOw = it.trace[it.kO];
  const when = tAw != null && tPw != null && tOw != null && tOw !== tAw ? ((tPw - tAw) / (tOw - tAw) >= 0.5 ? "mostly before" : "mostly after") : null;
  const pc = (x: number) => `${x >= 0 ? "+" : "−"}${(Math.abs(Math.exp(x / 1e4) - 1) * 100).toFixed(1)}%`; // log bps → simple %
  const big = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(x).toLocaleString("en-US")}`;
  return new ImageResponse(
    <div style={{ width: 1200, height: 630, display: "flex", flexDirection: "column", background: C.bg, color: C.ink, position: "relative", fontFamily: "Sans" }}>
      <Grid />
      {head(`WEEKEND DESK · ${w.id} · REPLAYED BY THE FROZEN RULE`)}
      <div style={{ display: "flex", flexDirection: "column", padding: "14px 40px 0" }}>
        <div style={{ display: "flex", fontFamily: "Sans", fontSize: 22, color: C.muted }}>xStocks trade on Solana all weekend while the NYSE is shut. Pool prices, not the NYSE print.</div>
        <div style={{ display: "flex", alignItems: "baseline", fontFamily: "BS", fontWeight: 800, fontSize: 50, lineHeight: 1.04, textTransform: "uppercase", marginTop: 6 }}>
          <span style={{ textTransform: "none" }}>{tk}</span><span>{":\u00a0rule said\u00a0"}</span><span style={{ color: called ? C.before : C.muted }}>{called ? `${big(Math.round(it.shat!))} bps` : "no call"}</span><span>{"\u00a0·\u00a0"}</span><span style={{ color: C.after }}>{`it went ${big(S)} bps`}</span><span style={{ fontSize: 32, color: C.after }}>{`\u00a0(${pc(S)} PRICE)`}</span>
        </div>
        <div style={{ display: "flex", fontFamily: "Sans", fontSize: 19, color: C.muted, marginTop: 2 }}>
          {`bps are log returns · Sun ${w.A.slice(11, 16)} → Mon ${w.O.slice(11, 16)} UTC${when ? `, ${when} the ${w.open.slice(11, 16)} bell` : ""}${coin !== null ? ` · CoinGecko’s own ${tk} price: ${big(coin)} bps` : ""}`}
        </div>
        <div style={{ display: "flex", alignItems: "center", marginTop: 10, gap: 16 }}>
          <div style={{ display: "flex", fontFamily: "BS", fontWeight: 800, fontSize: 26, letterSpacing: 1, color: C.before }}>{`THE WEEKEND, NYSE SHUT: ${big(d.R)} BPS =`}</div>
          <div style={{ display: "flex", width: 470, height: 44, border: `3px solid ${C.ink}`, fontFamily: "BS", fontWeight: 800, fontSize: 24, letterSpacing: 1 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: `${(100 * Math.abs(d.s)) / tot}%`, minWidth: 188, flexShrink: 1, padding: "0 8px", fontSize: 22, whiteSpace: "nowrap", background: "#D3DFE8", color: C.before, borderRight: `3px solid ${C.ink}` }}>{`${big(d.s)} SOL EXPLAINS`}</div>
            <div style={{ display: "flex", alignItems: "center", paddingLeft: 14, paddingRight: 8, flexGrow: 1, minWidth: 150, whiteSpace: "nowrap", background: C.before, color: "#EDF2F3" }}>{`${big(d.rest)} THE REST`}</div>
          </div>
        </div>
      </div>
      <div style={{ display: "flex", padding: "8px 40px 0" }}><Trace w={w} tk={tk} width={1120} height={232} /></div>
      <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 40px", fontFamily: "BS", fontWeight: 600, fontSize: 24, letterSpacing: 2 }}>
        <span style={{ color: C.before }}>STEEL PEN · NYSE SHUT</span>
        <span style={{ display: "flex", alignItems: "center", color: C.ink, fontWeight: 800, fontSize: 28, letterSpacing: 3 }}><img src={MARK} width={30} height={30} style={{ marginRight: 10 }} alt="" />WEEKEND DESK<span style={{ fontFamily: "Mono", fontWeight: 500, fontSize: 19, letterSpacing: 0, color: C.muted, marginLeft: 12, marginTop: 6 }}>weekend-desk.vercel.app</span></span>
        <span style={{ color: C.after }}>VERMILION PEN · FROM THE BELL</span>
      </div>
      <div style={{ position: "absolute", left: 70, top: 316, display: "flex", background: "rgba(227,234,235,0.86)", border: `4px dashed ${hit === null ? C.muted : hit ? C.hit : C.after}`, color: hit === null ? C.muted : hit ? C.hit : C.after, padding: "4px 14px 1px", fontFamily: "BS", fontWeight: 800, fontSize: 26, transform: "rotate(-2deg)", letterSpacing: 2 }}>
            <span style={{ color: C.ink }}>{"REPLAY\u00a0·\u00a0"}</span><span>{called ? `${hit ? "RIGHT" : "WRONG"} WAY${inBand === null ? "" : inBand ? " · IN BAND" : " · OUT OF BAND"}` : "NO CALL"}</span>
          </div>
    </div>,
    { width: 1200, height: 630, fonts },
  );
}
