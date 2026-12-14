// Server pieces shared by /pitch and /judge. Every value comes in through `f` (web/pitch-data.ts → committed files).
import { fmtBps } from "./data";
import { decomposition } from "./format";
import { blob, type PitchFacts } from "./pitch-data";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const utcDay = (iso: string) => { const d = new Date(iso); return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
export const utcHm = (iso: string) => iso.slice(11, 16);
export const hMin = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
export const short = (s: string, a = 4, b = 4) => `${s.slice(0, a)}…${s.slice(-b)}`;

/** The memo's call field, ticker by ticker ("SPYx:NC" or "SPYx:Ŝ:lo:hi"). */
export function memoCalls(memo: string) {
  const field = memo.split("|")[4] ?? "";
  const items = field.split(",").filter(Boolean);
  return { total: items.length, noCall: items.filter((x) => x.endsWith(":NC")).length };
}

export type SealState = "none" | "sealed" | "scored" | "withheld";
export const sealState = (f: PitchFacts): SealState => (!f.seal ? "none" : f.score ? "scored" : f.record?.scoreStatus ? "withheld" : "sealed");

/** The live seal as a card: stamp, times, cohort, link. */
export function SealCard({ f, compact = false }: { f: PitchFacts; compact?: boolean }) {
  const st = sealState(f);
  if (!f.seal) return (
    <aside className="sc-seal" aria-label="Seal status"><span className="stamp st-pending">Not yet sealed</span>
      <p className="sc-seal-note">No desk seal is committed for {f.blockId}.</p></aside>
  );
  const s = f.seal, mc = memoCalls(s.memo);
  return (
    <aside className="sc-seal" aria-label={`Seal status for ${f.blockId}`}>
      <div className="sc-seal-top">
        {st === "scored"
          ? <span className="stamp st-opened">Opened <span className="hash">{s.callSha256.slice(0, 8)}</span></span>
          : <span className="stamp st-sealed">Sealed <span className="hash">{s.callSha256.slice(0, 8)}</span></span>}
        <span className="sc-seal-net data">{s.cluster} · slot {s.slot}</span>
      </div>
      <dl className="sc-seal-rows">
        <div><dt>Weekend</dt><dd className="data">{f.blockId} · anchor {utcDay(f.times.A)} {utcHm(f.times.A)} UTC</dd></div>
        <div><dt>Sealed</dt><dd className="data">{s.blockTimeUtc.replace("T", " ").replace("Z", "")} UTC</dd></div>
        {f.toBellMin !== null && <div><dt>Before the bell</dt><dd className="data">{hMin(f.toBellMin)} ({utcHm(f.times.open)} UTC)</dd></div>}
        {!compact && <div><dt>Cohort</dt><dd>{s.cohort === "later-information" ? `later information: +${s.sealLagMin} min after the anchor` : `main: +${s.sealLagMin} min after the anchor`}</dd></div>}
        <div><dt>The call</dt><dd>{mc.noCall === mc.total ? `NO CALL on all ${mc.total} tickers` : `${mc.total - mc.noCall} calls, ${mc.noCall} NO CALL`}</dd></div>
        <div><dt>Score</dt><dd>{st === "scored" ? <>scored {f.score!.scoredAtUtc.replace("T", " ").replace(/:\d\dZ$/, "")} UTC</> : st === "withheld" ? <>{f.record!.scoreStatus}</> : <>after the outcome hour, {utcHm(f.times.O)} UTC</>}</dd></div>
      </dl>
      <a className="btn btn-ghost sc-seal-link" href={s.explorer} target="_blank" rel="noopener">Open the transaction ↗</a>
    </aside>
  );
}

/** The live call, ticker by ticker: the model's number inside (or outside) its price-noise floor; after the score, where the open landed. */
export function FloorStrips({ f }: { f: PitchFacts }) {
  const items = f.record?.call?.items ?? [];
  if (!items.length) return null;
  const sc = new Map((f.score?.items ?? []).map((x) => [x.ticker, x]));
  const span = Math.max(60, ...items.flatMap((it) => [it.floorBps, Math.abs(it.model), Math.abs(sc.get(it.ticker)?.S ?? 0)])) * 1.15;
  const X = (v: number) => `${50 + (Math.max(-span, Math.min(span, v)) / span) * 50}%`;
  return (
    <div className="sc-floors" role="table" aria-label={`The ${f.blockId} call, ticker by ticker`}>
      <div className="sc-fl-row sc-fl-head" role="row">
        <span role="columnheader">Ticker</span><span role="columnheader">Weekend = SOL + rest</span>
        <span role="columnheader">The rule’s number against its floor <span className="sc-fl-axis data">±{Math.round(span)} bps</span></span><span role="columnheader">{f.score ? "The open" : "Verdict"}</span>
      </div>
      {items.map((it, j) => {
        const s = sc.get(it.ticker);
        const d = decomposition(it.rBps, it.sBps);
        return (
          <div className="sc-fl-row" role="row" key={it.ticker} style={{ ["--j" as string]: j }}>
            <span role="cell" className="tk sc-fl-tk">{it.ticker}</span>
            <span role="cell" className="data sc-fl-split">{fmtBps(d.R, 0)} = <span className="sc-sol">{fmtBps(d.s, 0)} SOL</span> <span className="sc-rest">{fmtBps(d.rest, 0)} rest</span></span>
            <span role="cell" className="sc-fl-cell">
              <span className="sc-fl-track" aria-hidden="true">
                <span className="sc-fl-floor" style={{ left: X(-it.floorBps), width: `${(it.floorBps / span) * 100}%` }} />
                <span className="sc-fl-zero" />
                {s?.S != null && <span className="sc-fl-open" style={{ left: X(s.S) }} />}
                <span className="sc-fl-dot" style={{ left: X(it.model) }} />
              </span>
              <span className="sc-fl-read data">model {fmtBps(it.model, 1)} · floor ±{it.floorBps.toFixed(1)}</span>
            </span>
            <span role="cell" className="sc-fl-verdict">
              {s?.S != null
                ? <><span className="data sc-fl-S">{fmtBps(s.S, 1)} bps</span>{s.nc ? <span className="stamp stamp-sm st-nc">No call</span> : <span className={`stamp stamp-sm ${s.hit ? "st-hit" : "st-miss"}`}>{s.hit ? "Right way" : "Wrong way"}</span>}</>
                : it.status === "abstain" ? <span className="stamp stamp-sm st-nc">No call</span> : <span className="data">{fmtBps(it.shat, 0)} bps</span>}
            </span>
          </div>
        );
      })}
      <p className="sc-fl-key"><span className="sc-k-floor" /> price-noise floor <span className="sc-k-dot" /> the rule’s number (sealed){f.score ? <> <span className="sc-k-open" /> the open, 30 min after the bell</> : null} · bps from the anchor price; 100 bps ≈ 1%</p>
    </div>
  );
}

/** The CoinGecko endpoints in the product, each with the file that calls it (same rows as README "How CoinGecko API is used"). */
export const ENDPOINTS: { ep: string; feeds: string; file: string; line?: number }[] = [
  { ep: "/rwas/{id}?tokens=true", feeds: "issuer → Solana mint of each xStock", file: "scripts/fetch.ts", line: 136 },
  { ep: "/onchain/networks/solana/tokens/{mint}/pools", feeds: "every USDC / USDT / SOL pool per token", file: "scripts/fetch.ts", line: 41 },
  { ep: "/onchain/networks/solana/pools/{pool}/ohlcv/hour", feeds: "the hourly price series, stitched per ticker", file: "scripts/fetch.ts", line: 77 },
  { ep: "/coins/solana/market_chart/range", feeds: "hourly SOL: the “SOL’s part” leg", file: "scripts/fetch.ts", line: 116 },
  { ep: "/coins/{id}/market_chart/range", feeds: "CoinGecko’s own xStock price, a check on the stitching", file: "scripts/fetch.ts", line: 139 },
  { ep: "/onchain/networks/solana/pools/{pool}/trades", feeds: "proved a candle is labelled by its start", file: "scripts/spike.ts", line: 84 },
  { ep: "/onchain/wallets/{address}/balances", feeds: "/me: a wallet’s xStocks × the call’s band", file: "app/api/me/route.ts", line: 35 },
];
export const EndpointLink = ({ e }: { e: (typeof ENDPOINTS)[number] }) => (
  <a className="data" href={blob(e.file, e.line)} target="_blank" rel="noopener">{e.file}{e.line ? `:${e.line}` : ""}</a>
);
