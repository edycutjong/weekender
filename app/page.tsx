import Link from "next/link";
import Roll from "../web/Roll";
import Verify, { type Receipt } from "../web/Verify";
import Countdown from "../web/Countdown";
import { bt, blockTimes, DESK, explorerTx, fmtBps, fmtUsd, frontReplay, latestReplay, liveCall, receipts, rehearsalSeal, RULE_SHA, upcomingBlock, web } from "../web/data";
import type { LiveCall } from "../web/types";
import { decomposition } from "../web/format";

export const revalidate = 30;

const DOW = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const two = (n: number) => String(n).padStart(2, "0");
const hm = (iso: string, offH = 0) => { const d = new Date(Date.parse(iso) + offH * 3600e3); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
const dayLabel = (iso: string) => { const d = new Date(iso); return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export default async function CallPage() {
  const blockId = upcomingBlock();
  const bt0 = blockTimes(blockId);
  const now = Date.now();
  const { call, error, rpc } = await liveCall(blockId);
  const last = latestReplay();
  const { weekend: shown, allAbstainAfter } = frontReplay();
  const rs = rehearsalSeal();
  const darkHours = (Date.parse(bt0.open) - Date.parse(bt0.F)) / 3600e3;
  const anchorPassed = now >= Date.parse(bt0.A), bellPassed = now >= Date.parse(bt0.open);
  const volShut = Object.values(last.items).reduce((s, it) => s + it.volUsdWhileShut, 0);
  const k = bt.kappa.kappa, dp = bt.deployedPolicy.mae, hr = bt.hitRateNonAbstained;
  const status = call ? (call.score ? "scored" : bellPassed ? "bell" : call.late ? "late" : "sealed") : anchorPassed ? (bellPassed ? "missed" : "due") : "pending";

  const rcpts: Receipt[] = [];
  if (call) rcpts.push({
    id: "live", title: `The call for ${bt0.id}`, kind: "call", cluster: "mainnet", signature: call.signature, desk: DESK.mainnet,
    explorer: explorerTx(call.signature, "mainnet"), file: `/raw/calls/mainnet-${bt0.id}.call.json`, fileLabel: "call JSON",
    note: call.json === "committed" ? "Mainnet. The memo carries the call; the JSON it hashes holds every input." : "Mainnet. The call JSON is not committed yet: the memo alone is the call (the JSON check will fail until it is).",
    openIso: bt0.open, anchorIso: bt0.A,
  });
  rcpts.push({
    id: "rule", title: "The rule, frozen", kind: "rule", cluster: "devnet", signature: receipts.rule.signature, desk: DESK.devnet,
    explorer: explorerTx(receipts.rule.signature, "devnet"), file: receipts.rule.file, fileLabel: "RULE.md",
    note: `RULE.md v1 (sha256 ${RULE_SHA.slice(0, 8)}…) committed and pushed ${receipts.rule.pushedAtUtc.slice(0, 16).replace("T", " ")} UTC, before any real-data call; this devnet memo timestamps it.`,
  });
  rcpts.push({
    id: "record", title: "The backtest, recorded", kind: "record", cluster: "devnet", signature: receipts.record.signature, desk: DESK.devnet,
    explorer: explorerTx(receipts.record.signature, "devnet"), file: receipts.record.file, fileLabel: "backtest.json", ruleFile: receipts.rule.file,
    note: `Every number on these pages comes from data/backtest.json; this devnet memo binds its hash to the rule (${receipts.record.blockTimeUtc.slice(0, 16).replace("T", " ")} UTC).`,
  });
  if (rs) rcpts.push({
    id: "w49", title: `Rehearsal: ${rs.blockId} replayed`, kind: "call", cluster: "devnet", signature: rs.signature, desk: DESK.devnet,
    explorer: explorerTx(rs.signature, "devnet"), file: rs.file, fileLabel: "call JSON", openIso: blockTimes(rs.blockId).open, replay: true,
    note: "A dress rehearsal of the seal path on devnet: last weekend's call, sealed days after its open. It is labelled late and never counted.",
  });

  return (
    <>
      <section className="hero">
        <div className="hero-top">
          <div>
            <p className="eyebrow">Weekend Desk · {bt0.id} · anchor Sunday 22:00 UTC</p>
            <h1>The call for {dayLabel(bt0.open)}<span className="bell">Bell {hm(bt0.open)} UTC · {hm(bt0.open, 7)} WIB</span></h1>
            <p className="hero-sub">
              xStocks trade on Solana for <strong>{darkHours.toFixed(1)} hours</strong> while the NYSE is shut. The desk splits the weekend move into the
              part <strong>SOL explains</strong> and the rest, <strong>seals</strong> a call on Solana, and scores it 30 minutes after the open, by a rule whose hash went on Solana devnet before the backtest was recorded and before this call.
            </p>
            <p className="hero-user">
              <span className="hu-who">Hold TSLAx or NVDAx over the weekend?</span> <Link href="/me">My exposure</Link> prices the desk&apos;s call band in dollars on the six xStocks the desk covers, for any Solana wallet (CoinGecko wallet balances): the sealed call once it is on chain, the latest replay (a past weekend) until then. No call, no dollar figure.
            </p>
          </div>
          <SealBox call={call} status={status} bt0={bt0} error={error} keyed={rpc.keyed} />
        </div>
        <HeroStrip shown={shown} />
      </section>

      {call && <LiveTable call={call} />}

      <section aria-labelledby="last-h" style={{ marginTop: 18 }}>
        <Roll weekend={shown} tickers={web.tickers} pools={web.pools} label={`Chart roll ${shown.id}, replayed`} banner={<>
          <h2 id="last-h">{shown.id === last.id ? "Last weekend" : "The latest weekend with a call"} · {shown.id}</h2>
          <span className="stamp stamp-sm st-replay">Replayed by the frozen rule — not sealed at the time</span>
          <Link href="/weekends" className="roll-more">all {web.weekends.length} weekends →</Link>
          {allAbstainAfter.length > 0 && <p className="roll-note">After it, {allAbstainAfter.join(" and ")}: the rule said NO CALL on all six tickers (every number inside its noise floor). <Link href={`/weekends?w=${allAbstainAfter.at(-1)}`}>See {allAbstainAfter.at(-1)} →</Link></p>}
        </>} />
        <div className="roll-legend" style={{ border: "2px solid var(--ink)", borderTop: 0, marginTop: -8 }}>
          <span className="lg"><i className="i-before" /> pen before the bell</span>
          <span className="lg"><i className="i-after" /> pen from the bell</span>
          <span className="lg"><i className="i-ghost" /> SOL-explained path (β × SOL)</span>
          <span className="lg"><i className="i-band" /> sealed 80% band</span>
          <span className="lg"><i className="i-floor" /> no-call floor (price noise)</span>
          <span className="lg"><i className="i-stretch" /> from the bell: time drawn <span className="x-wide">4×</span><span className="x-narrow">10×</span> wider</span>
          <span className="lg lg-key"><b>WEEKEND</b> move while the NYSE was shut · <b>CALL</b> the rule&apos;s number for the move from Sunday 22:00 UTC to 30 min after the open, with its 80% band · <b>OPEN</b> what happened · <b>RIGHT/WRONG WAY</b> the direction · bps are log-return basis points (100 ≈ 1%)</span>
        </div>
        {(() => {
          const tk = web.tickers.reduce((a, b) => (Math.abs(shown.items[b]?.S ?? 0) > Math.abs(shown.items[a]?.S ?? 0) ? b : a));
          const it = shown.items[tk];
          return it.coinSnapBps !== null ? <p className="caption" style={{ marginTop: 10 }}>Cross-check on the biggest open snap: {tk} moved <span className="data">{fmtBps(it.S, 0)} bps</span> from the anchor to the outcome hour in the stitched pools; CoinGecko&apos;s own {web.coinIds[tk]} price moved <span className="data">{fmtBps(it.coinSnapBps, 0)} bps</span> over the same hours.</p> : null;
        })()}
      </section>

      <section className="sheet" aria-labelledby="rec-h">
        <div className="sheet-h"><h2 id="rec-h">The backtest</h2><span className="stamp stamp-sm st-replay">replayed — none sealed at the time</span><span className="note">{bt.weekends.evaluated} weekends × {bt.kappa.tickers} tickers, replayed by rule v1 · <Link href="/method">method →</Link></span></div>
        <p className="claim">{String(bt.claim).replace(/\.$/, "").replace(/(^|[\s(\[,])-(\d)/g, "$1−$2")}.</p>
        <p className="prose" style={{ marginTop: -4 }}>What is measured: the xStock pool-aggregate repricing between Sunday 22:00 UTC and the first clean hour ≥ 30 min after Monday&apos;s US cash open. It is not the NYSE print, and the CME futures reopen (Sunday 23:00 UTC in winter) falls inside it.</p>
        <p className="prose muted">κ is the share of the weekend move that the Monday open gives back. The published headline is the decomposition and the sealed record, because the backtest says the forecast alone does not earn the lead: it beats none of the three baselines, and the rule abstains on {pct(bt.k6.abstainRate)} of ticker-weekends.</p>
        <div className="cols">
          <div className="cell"><div className="k">Return rate <span className="lc">κ</span></div><div className="big">{neg(k.value.toFixed(2))}<small> [{neg(k.lo.toFixed(2))}, {neg(k.hi.toFixed(2))}]</small></div><p>95% weekend-clustered bootstrap, {bt.bootstrap.resamples.toLocaleString("en")} resamples.</p></div>
          <div className="cell"><div className="k">Error of the deployed call</div><div className="big">{dp.deployed.toFixed(1)}<small> bps MAE</small></div><p>vs no move {dp.b0.toFixed(1)} · back to Friday {dp.b1.toFixed(1)} · unsplit {dp.b2.toFixed(1)}. Beats none.</p></div>
          <div className="cell"><div className="k">Calls made</div><div className="big">{bt.k6.nonAbstained}<small> of {bt.k6.evaluatedRows}</small></div><p>The rule says NO CALL when its number is inside that ticker&apos;s price-noise floor.</p></div>
          <div className="cell"><div className="k">Direction right</div><div className="big">{pct(hr.value)}</div><p className="data" style={{ fontSize: 16 }}>[{pct(hr.lo)}, {pct(hr.hi)}]</p><p>On the {bt.k6.nonAbstained} calls made. In the 80% band: {pct(bt.inBand.pooled.value)} of {bt.inBand.pooled.n}.</p></div>
        </div>
      </section>

      <section className="sheet" aria-labelledby="cg-h">
        <div className="sheet-h"><h2 id="cg-h">Last weekend on Solana</h2><span className="note">Data by CoinGecko API</span></div>
        <p className="claim" style={{ maxWidth: "48ch" }}><span className="data">{fmtUsd(volShut)}</span> of these six xStocks traded in USDC/USDT pools on Solana while the NYSE was shut ({last.id}).</p>
        <div className="tscroll">
          <table className="t">
            <thead><tr><th>Ticker</th><th>Pools</th><th>Volume while shut</th><th>Stitched P(A)</th><th>CoinGecko price at A</th><th>Gap</th></tr></thead>
            <tbody>
              {web.tickers.map((t) => { const it = last.items[t]; return (
                <tr key={t}><td><b>{t}</b></td><td className="data">{web.pools[t].length}</td><td className="data">{fmtUsd(it.volUsdWhileShut)}</td><td className="data">${it.pA.toFixed(2)}</td>
                  <td className="data">{it.coinAtA ? `$${it.coinAtA.usd.toFixed(2)}` : "—"}</td><td className="data">{it.coinAtA ? `${fmtBps(it.coinAtA.gapBps, 1)} bps` : "—"}</td></tr>
              ); })}
            </tbody>
          </table>
        </div>
        <p className="caption" style={{ marginTop: 10 }}>
          Volume and stitched prices: <code>/onchain/networks/solana/pools/&#123;pool&#125;/ohlcv/hour</code> on every admitted pool (pools from <code>/onchain/networks/solana/tokens/&#123;mint&#125;/pools</code>, mints from <code>/rwas/&#123;id&#125;</code>).
          CoinGecko price: <code>/coins/&#123;id&#125;/market_chart/range</code> for {Object.values(web.coinIds).filter(Boolean).join(", ")}. SOL: <code>/coins/solana/market_chart/range</code>.
          Fixture recorded {web.fixtureCutAtUtc.slice(0, 16).replace("T", " ")} UTC (sha256 {web.fixtureSha256.slice(0, 8)}…), so this page needs no key.
        </p>
      </section>

      <section className="sheet" aria-labelledby="v-h" id="verify">
        <div className="sheet-h"><h2 id="v-h">Receipts on chain — check them here</h2><span className="note">sha256 recomputed in your browser · runs as you scroll here</span></div>
        <Verify receipts={rcpts} />
      </section>
    </>
  );
}

/** log-return bps → simple %, the conversion every % on the site uses */
const neg = (x: string) => x.replace(/^-/, "−");
const pctOf = (b: number) => `${b >= 0 ? "+" : "−"}${(Math.abs(Math.exp(b / 1e4) - 1) * 100).toFixed(1)}%`;

/** The front ticker's trace in miniature: steel pen to the bell, vermilion after, post-bell hours 4× wider (same scale as the roll). */
function MiniTrace({ w, tk }: { w: ReturnType<typeof frontReplay>["weekend"]; tk: string }) {
  const it = w.items[tk];
  const W = 600, H = 96, n = w.hours, kBell = (Date.parse(w.open) - Date.parse(w.F)) / 3600e3, kP = Math.ceil(kBell) - 1, total = kP + (n - 1 - kP) * 4;
  const X = (k: number) => 6 + ((k <= kP ? k : kP + (k - kP) * 4) / total) * (W - 12);
  const vals = [...it.trace.filter((v): v is number => v !== null), 0];
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.08 + 5;
  const Y = (v: number) => H - ((v - lo + pad) / (hi - lo + 2 * pad)) * H;
  const seg = (a: number, b: number) => { let d = "", pen = false; for (let k = a; k <= b; k++) { const v = it.trace[k]; if (v === null) { pen = false; continue; } d += `${pen ? "L" : "M"}${X(k).toFixed(1)} ${Y(v).toFixed(1)} `; pen = true; } return d; };
  return (
    <svg className="mini-trace" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${tk} ${w.id}: ${fmtBps(it.rBps, 0)} bps while the NYSE was shut, then ${fmtBps(it.S, 0)} bps from the anchor to 30 min after the open`}>
      <line x1="0" x2={W} y1={Y(0)} y2={Y(0)} className="mt-zero" />
      <rect x={X(it.kA)} y="0" width={X(it.kO) - X(it.kA)} height={H} className="mt-zone" />
      <line x1={X(kBell)} x2={X(kBell)} y1="0" y2={H} className="mt-bell" />
      <path d={seg(0, kP)} className="mt-before" />
      <path d={seg(kP, n - 1)} className="mt-after" />
    </svg>
  );
}

function HeroStrip({ shown }: { shown: ReturnType<typeof frontReplay>["weekend"] }) {
  // Rule: the ticker with the largest |weekend move| on the front-page weekend.
  const tk = web.tickers.reduce((a, b) => (Math.abs(shown.items[b]?.rBps ?? 0) > Math.abs(shown.items[a]?.rBps ?? 0) ? b : a));
  const it = shown.items[tk];
  const d = decomposition(it.rBps, it.sBps);
  const tot = Math.abs(d.s) + Math.abs(d.rest) || 1;
  const k = bt.kappa.kappa;
  return (
    <div className="hero-strip">
      <div className="hs-cell">
        <div className="k">The split · <span className="lc">{tk}</span> · {shown.id}</div>
        <div className="hs-big">{fmtBps(d.R, 0)}<small className="hs-unit">bps ({pctOf(d.R)}) while the NYSE was shut</small></div>
        <div className="hs-bar" role="img" aria-label={`${fmtBps(d.s, 0)} bps explained by SOL, ${fmtBps(d.rest, 0)} bps the rest`}>
          <span className="hs-sol" style={{ flexBasis: `${(100 * Math.abs(d.s)) / tot}%` }}>{fmtBps(d.s, 0)} SOL</span>
          <span className="hs-rest" style={{ flexBasis: `${(100 * Math.abs(d.rest)) / tot}%` }}>{fmtBps(d.rest, 0)} the rest</span>
        </div>
        <p>Log-return bps; 100 ≈ 1%.</p>
      </div>
      <div className="hs-cell">
        <div className="k">The pen change at the bell</div>
        <MiniTrace w={shown} tk={tk} />
        <p>Then <b className="data">{fmtBps(it.S, 0)} bps</b> ({pctOf(it.S)}) by 30 min after the open.</p>
      </div>
      <div className="hs-cell">
        <div className="k">Return rate <span className="lc">κ</span> · in-sample</div>
        <div className="hs-big">{neg(k.value.toFixed(2))}<small className="hs-unit">[{neg(k.lo.toFixed(2))}, {neg(k.hi.toFixed(2))}] 95% CI · N = {bt.kappa.n}</small></div>
        <p>Share of the weekend move the Monday open gives back, over {bt.kappa.n} ticker-weekends ({bt.kappa.weekends} × {bt.kappa.tickers}). The interval spans 0. <Link href="/method#m-claim">How →</Link></p>
      </div>
      <p className="hs-src">{tk} is picked by rule: the largest weekend move on the latest weekend with a call.{it.coinSnapBps !== null ? <> CoinGecko&apos;s own {web.coinIds[tk]} price moved <span className="data">{fmtBps(it.coinSnapBps, 0)}</span> over the same hours as the {fmtBps(it.S, 0)}: a check on our pool stitching (both are on-chain prices), not on the NYSE.</> : null}<br />CoinGecko calls behind all three: <code>/onchain/networks/solana/pools/&#123;pool&#125;/ohlcv/hour</code> · <code>/coins/solana/market_chart/range</code> · <code>/coins/&#123;id&#125;/market_chart/range</code></p>
    </div>
  );
}

function SealBox({ call, status, bt0, error, keyed }: { call: LiveCall | null; status: string; bt0: ReturnType<typeof blockTimes>; error: string | null; keyed: boolean }) {
  const lagLabel = call ? `${call.sealLagMin >= 0 ? "+" : ""}${call.sealLagMin} min after the anchor` : "";
  return (
    <aside className="seal-box" aria-label="Seal status">
      <div>
        {status === "pending" && <span className="stamp st-pending">Not yet sealed</span>}
        {status === "due" && <span className="stamp st-pending">Anchor passed · seal due</span>}
        {status === "missed" && <span className="stamp st-miss">No seal before the bell</span>}
        {call && status !== "scored" && <span className={`stamp ${call.late ? "st-miss" : "st-sealed"} stamp-in`}>{call.late ? "Late" : "Sealed"} <span className="hash">{call.sha256.slice(0, 8)}</span></span>}
        {status === "scored" && <span className="stamp st-opened stamp-in">Opened <span className="hash">{call!.sha256.slice(0, 8)}</span></span>}
      </div>
      {call ? (
        <>
          <div className="row"><span className="k">Sealed</span><span className="data">{new Date(call.blockTime * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</span></div>
          <div className="row"><span className="k">Lag</span><span className="data">{lagLabel}{call.cohort === "later-information" ? " · later-information cohort" : ""}</span></div>
          {status === "bell" && <div className="row"><span className="k">Status</span><span>bell passed — scoring pending (outcome hour {bt0.O.slice(11, 16)} UTC)</span></div>}
          <div className="seal-actions"><a className="btn" href="#verify">Verify</a><a className="btn btn-ghost" href={explorerTx(call.signature, "mainnet")} target="_blank" rel="noopener">Open transaction ↗</a></div>
        </>
      ) : (
        <>
          <div className="row"><span className="k">Anchor</span><span className="data">Sun {bt0.A.slice(8, 10)} Dec {bt0.A.slice(11, 16)} UTC · {hm(bt0.A, 7)} WIB</span></div>
          <Countdown iso={bt0.A} passed="anchor passed — the seal lands from the chain" />
          <div className="row"><span className="k">Bell</span><span className="data">Mon {bt0.open.slice(8, 10)} Dec {bt0.open.slice(11, 16)} UTC · {hm(bt0.open, 7)} WIB</span></div>
          <Countdown iso={bt0.open} passed="the bell has rung" />
          <p className="muted" style={{ fontSize: 16, margin: 0 }}>Computed from CoinGecko rows ending at the anchor (<code>/ohlcv/hour</code> per pool, <code>/coins/solana/market_chart/range</code>), {status === "pending" || status === "due" || status === "missed" ? "to be sealed on mainnet by the desk" : "sealed on mainnet by the desk"} <a href={`https://explorer.solana.com/address/${DESK.mainnet}`} target="_blank" rel="noopener" className="data">{DESK.mainnet.slice(0, 4)}…{DESK.mainnet.slice(-4)}</a>. Read from the chain every 30 s{keyed ? "" : " (public RPC)"}.</p>
        </>
      )}
      {error && <p className="muted" style={{ fontSize: 16, margin: 0 }}>Chain read failed ({error}); showing what is committed.</p>}
    </aside>
  );
}

function LiveTable({ call }: { call: LiveCall }) {
  const sc = new Map((call.score?.items ?? []).map((s) => [s.ticker, s]));
  const span = Math.max(100, ...call.items.flatMap((it) => [Math.abs(it.lo ?? 0), Math.abs(it.hi ?? 0), Math.abs(sc.get(it.ticker)?.S ?? 0)])) * 1.1;
  const X = (v: number) => 50 + (v / span) * 50;
  return (
    <section aria-label="The sealed call" className="roll" style={{ marginTop: 10 }}>
      <div className="roll-head"><div className="roll-clock data">memo {call.memo.length} bytes · rule {call.ruleHash8}</div><div className="roll-phase ph-sealed">{call.score ? "THE CALL, SCORED" : "THE SEALED CALL · bps from the anchor price to 30 min after the open"}</div><div /></div>
      {call.items.map((it) => {
        const s = sc.get(it.ticker);
        return (
          <div className="lane" key={it.ticker} style={{ minHeight: 76 }}>
            <div className="lane-id"><span className="tk">{it.ticker}</span></div>
            <div className="lane-chart" style={{ cursor: "default" }}>
              <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
                <line x1="50" x2="50" y1="0" y2="40" className="g-zero" />
                {!it.nc && it.lo !== null && it.hi !== null && <rect x={X(it.lo)} width={X(it.hi) - X(it.lo)} y="12" height="16" className="band" />}
                {!it.nc && <line x1={X(it.shat!)} x2={X(it.shat!)} y1="6" y2="34" className="shat" />}
                {s?.S != null && <line x1={X(s.S)} x2={X(s.S)} y1="2" y2="38" className="g-mark mk-bell" style={{ strokeWidth: 3 }} />}
              </svg>
            </div>
            <div className="lane-read">
              <div className="rd-row"><span className="rd-k">CALL</span>{it.nc ? <span className="rd-nc">NO CALL</span> : <span className="data rd-v rd-call">{fmtBps(it.shat)}<small> bps</small> <span className="rd-band">({it.lo === null ? "no band" : `${fmtBps(it.lo)}…${fmtBps(it.hi)}`})</span></span>}</div>
              {it.rBps !== undefined && it.sBps !== undefined && (() => { const d = decomposition(it.rBps!, it.sBps!); return <div className="rd-row"><span className="rd-k">WEEKEND</span><span className="data rd-split">{fmtBps(d.R, 0)} = {fmtBps(d.s, 0)} SOL {fmtBps(d.rest, 0)} rest</span></div>; })()}
              {s && <div className="rd-row"><span className="rd-k">OPEN</span><span className="data rd-v rd-after">{fmtBps(s.S, 1)}<small> bps</small></span>{s.nc ? <span className="stamp stamp-sm st-nc">NO CALL</span> : <span className={`stamp stamp-sm ${s.hit ? "st-hit" : "st-miss"}`}>{s.hit ? "RIGHT WAY" : "WRONG WAY"}{s.inBand !== null ? (s.inBand ? " · IN BAND" : " · OUT OF BAND") : ""}</span>}</div>}
            </div>
          </div>
        );
      })}
    </section>
  );
}
