import type { Metadata } from "next";
import Link from "next/link";
import Deck from "../../web/Deck";
import Roll from "../../web/Roll";
import MiniTrace from "../../web/MiniTrace";
import { CountUp, PlayOnView, Reveal, Terminal } from "../../web/Motion";
import { ENDPOINTS, EndpointLink, FloorStrips, SealCard, hMin, memoCalls, sealState, short, utcDay, utcHm } from "../../web/PitchParts";
import { REPO, SITE, blob, minus, pct1, pitchFacts, usdM, VERIFY_RECEIPT } from "../../web/pitch-data";
import { fmtBps, web } from "../../web/data";
import "../showcase.css";
import "./pitch.css";

export const metadata: Metadata = {
  title: "Pitch — the weekend move, sealed before the bell",
  description: "Weekend Desk in eleven slides: xStocks trade on Solana while the NYSE is shut; the desk splits the weekend move into SOL's part and the rest, seals a call on Solana before Monday's bell and scores it after. Every number is read from the repo. Data by CoinGecko API.",
};

const TITLES = [
  "Wall Street sleeps all weekend. Its tokens don't.",
  "The dark hours",
  "The split",
  "The rule, frozen first",
  "The seal",
  "The live call",
  "The record",
  "Data by CoinGecko API",
  "Solana, the notary",
  "Next Sunday",
  "Check it yourself",
];
const BELL_SLIDE = 5; // 0-based: the live-call slide, where the pen would re-ink at the bell

function Plate({ n, label, blockId }: { n: number; label: string; blockId: string }) {
  return (
    <header className="pk-plate">
      <span className="pk-plate-l"><Link href="/">Weekend Desk</Link> · chart {blockId} · sheet {String(n).padStart(2, "0")} of {TITLES.length}</span>
      <span className="pk-plate-c">{label}</span>
      <span className="pk-plate-r">Data by <a href="https://www.coingecko.com/en/api" rel="noopener">CoinGecko API</a></span>
    </header>
  );
}

export default function PitchPage() {
  const f = pitchFacts();
  const st = sealState(f);
  const bt = f.bt;
  const k = bt.kappa.kappa, mae = bt.deployedPolicy.mae, hr = bt.hitRateNonAbstained;
  const mc = f.seal ? memoCalls(f.seal.memo) : null;
  const ex = f.example, exIt = ex.item;
  const lastW = f.last.weekend;
  const rMax = Math.max(...f.tickers.map((t) => Math.abs(lastW.items[t].rBps)));
  const sum = f.score?.summary;
  const run3 = f.cg.run3.sixTickers + f.cg.run3.mstrx;

  return (
    <Deck titles={TITLES} bellAt={BELL_SLIDE} scored={!!f.score}>
      {/* 1 — cover */}
      <section className="pk-slide pk-cover" id="s1" aria-labelledby="s1-h">
        <Plate n={1} label={"Long Tail × CoinGecko · Analytics, Data & Media"} blockId={f.blockId} />
        <div className="pk-in pk-cover-grid">
          <div className="pk-cover-copy">
            <h1 id="s1-h" className="pk-h1">Wall Street sleeps all weekend. <em>Its tokens don’t.</em></h1>
            <p className="pk-lede">
              Six tokenized stocks traded <b>{usdM(f.last.volUsd)}</b> in Solana pools during the <b>{f.last.darkHours.toFixed(1)} hours</b> the NYSE was shut ({f.last.id}).
              Weekend Desk splits each weekend move into <b>SOL’s part</b> and <b>the rest</b>, <b>seals</b> a call on Solana before Monday’s bell, and scores it after.
            </p>
            <div className="pk-cta">
              <a className="btn" href={SITE}>Open the live desk ↗</a>
              <Link className="btn btn-ghost" href="/judge">Judge’s guide</Link>
              <a className="btn btn-ghost" href={REPO} target="_blank" rel="noopener">Source on GitHub ↗</a>
            </div>
          </div>
          <SealCard f={f} compact />
        </div>
        <figure className="pk-cover-trace" aria-label={`${ex.ticker} ${ex.weekend.id}, replayed by the frozen rule: the steel pen while the NYSE is shut, vermilion from the bell`}>
          <MiniTrace w={ex.weekend} tk={ex.ticker} className="mini-trace pk-big-trace" pathLength={1} />
          <figcaption className="data">{ex.ticker} {ex.weekend.id} · replayed by the frozen rule, not sealed at the time · the pen changes at the bell</figcaption>
        </figure>
        <p className="pk-hint" aria-hidden="true">→ / space to turn · swipe on a phone</p>
      </section>

      {/* 2 — the problem */}
      <section className="pk-slide" id="s2" aria-labelledby="s2-h">
        <Plate n={2} label="The dark hours" blockId={f.blockId} />
        <div className="pk-in pk-two">
          <div>
            <h2 id="s2-h" className="pk-h2">The NYSE closes Friday. <em>The price keeps moving.</em></h2>
            <p className="pk-body">xStocks are tokenized US shares that trade on Solana around the clock. From Friday’s close to Monday’s bell, nobody on Wall Street sees what they do. Someone holding TSLAx on Sunday night wants one number: <b>what will Monday’s open do with this move?</b></p>
          </div>
          <Reveal as="figure" className="pk-bars" aria-label={`${f.last.id}: each xStock's move while the NYSE was shut, in basis points`}>
            <figcaption className="pk-fig-h">{f.last.id} · move while the NYSE was shut · Friday close → Sunday 22:00 UTC</figcaption>
            {f.tickers.map((t, j) => {
              const r = lastW.items[t].rBps;
              return (
                <div className="pk-bar-row" key={t} style={{ ["--j" as string]: j }}>
                  <span className="tk">{t}</span>
                  <span className="pk-bar-track"><span className={`pk-bar ${r < 0 ? "neg" : "pos"}`} style={{ width: `${(Math.abs(r) / rMax) * 50}%` }} /></span>
                  <span className="data pk-bar-v">{fmtBps(r, 0)} bps</span>
                </div>
              );
            })}
          </Reveal>
        </div>
        <div className="pk-in">
          <div className="pk-receipts">
            <div><CountUp className="pk-num" value={f.last.darkHours} decimals={1} text={f.last.darkHours.toFixed(1)} /><span className="pk-unit">hours with the NYSE shut, {f.last.id}</span></div>
            <div><CountUp className="pk-num" value={f.last.volUsd / 1e6} decimals={1} text={usdM(f.last.volUsd)} /><span className="pk-unit">traded in Solana pools in those hours</span></div>
            <div><CountUp className="pk-num" value={f.volAll / 1e6} decimals={1} text={usdM(f.volAll)} /><span className="pk-unit">over all {f.evaluatedWeekends} evaluated weekends</span></div>
            <div><CountUp className="pk-num" value={f.candles} text={f.candles.toLocaleString("en-US")} /><span className="pk-unit">hourly candles from {f.pools} pools, stitched</span></div>
          </div>
        </div>
      </section>

      {/* 3 — the mechanism */}
      <section className="pk-slide" id="s3" aria-labelledby="s3-h">
        <Plate n={3} label="The split" blockId={f.blockId} />
        <div className="pk-in">
          <div className="pk-split-head">
            <h2 id="s3-h" className="pk-h2">Split every weekend in two: <em>SOL’s part,</em> and the rest.</h2>
            <div className="pk-formula data" aria-label="weekend move R equals beta times SOL's move plus the rest">R = β × SOL + rest</div>
          </div>
          <div className="pk-split">
            <div className="pk-split-k">{ex.ticker} · {ex.weekend.id} · while the NYSE was shut</div>
            <div className="pk-split-big data">{fmtBps(ex.split.R, 0)}<small> bps</small></div>
            <Reveal className="pk-split-bar" aria-label={`${fmtBps(ex.split.s, 0)} bps explained by SOL, ${fmtBps(ex.split.rest, 0)} bps the rest`}>
              <span className="pk-sb-sol" style={{ flexBasis: `${(100 * Math.abs(ex.split.s)) / (Math.abs(ex.split.s) + Math.abs(ex.split.rest))}%` }}><b className="data">{fmtBps(ex.split.s, 0)}</b> SOL’s part</span>
              <span className="pk-sb-rest" style={{ flexBasis: `${(100 * Math.abs(ex.split.rest)) / (Math.abs(ex.split.s) + Math.abs(ex.split.rest))}%` }}><b className="data">{fmtBps(ex.split.rest, 0)}</b> the rest</span>
            </Reveal>
            <p className="pk-small">β is the ticker’s trailing beta to SOL in the hours the NYSE is shut, fitted only on earlier weekends. The rule’s question: does Monday’s open give the rest back?</p>
          </div>
          <PlayOnView className="pk-roll">
            <Roll weekend={ex.weekend} tickers={[ex.ticker]} pools={web.pools} autoplayMs={4200} label={`Chart roll ${ex.weekend.id}, ${ex.ticker}, replayed`} banner={<>
              <span className="stamp stamp-sm st-replay">Replayed by the frozen rule — not sealed at the time</span>
              <span className="pk-roll-note">The real recorder from <Link href={`/weekends?w=${ex.weekend.id}`}>/weekends</Link>: steel pen while shut, vermilion from the bell.</span>
            </>} />
          </PlayOnView>
          {exIt.coinSnapBps !== null && <p className="pk-small pk-muted">Then {fmtBps(exIt.S, 0)} bps by 30 min after the open, in a thin pool; CoinGecko’s own {f.coinIds[ex.ticker]} price moved {fmtBps(exIt.coinSnapBps, 0)} over the same hours.</p>}
        </div>
      </section>

      {/* 4 — the frozen rule */}
      <section className="pk-slide" id="s4" aria-labelledby="s4-h">
        <Plate n={4} label="The rule, frozen first" blockId={f.blockId} />
        <div className="pk-in">
          <h2 id="s4-h" className="pk-h2">The rule was frozen <em>before it ran on real data.</em></h2>
          <Reveal as="ol" className="pk-timeline" aria-label="Rule timeline">
            <li style={{ ["--j" as string]: 0 }}><span className="pk-tl-t data">{f.rule.pushedAtUtc.slice(0, 10)} {utcHm(f.rule.pushedAtUtc)}:{f.rule.pushedAtUtc.slice(17, 19)}Z</span><b>RULE.md v1 pushed</b><span className="data">sha256 {f.rule.sha.slice(0, 8)}…</span><a href={blob("RULE.md")} target="_blank" rel="noopener">read the rule ↗</a></li>
            <li style={{ ["--j" as string]: 1 }}><span className="pk-tl-t data">{f.rule.blockTimeUtc.slice(0, 10)} {f.rule.blockTimeUtc.slice(11, 19)}Z</span><b>Its hash on Solana</b><span className="data">wd1rule · devnet</span><a href={f.explorerTx(f.rule.signature, "devnet")} target="_blank" rel="noopener">{short(f.rule.signature, 6, 4)} ↗</a></li>
            <li style={{ ["--j" as string]: 2 }}><span className="pk-tl-t data">{f.recordReceipt.blockTimeUtc.slice(0, 10)} {f.recordReceipt.blockTimeUtc.slice(11, 19)}Z</span><b>Backtest recorded</b><span className="data">wd1rec · devnet</span><a href={f.explorerTx(f.recordReceipt.signature, "devnet")} target="_blank" rel="noopener">{short(f.recordReceipt.signature, 6, 4)} ↗</a></li>
            {f.seal && <li style={{ ["--j" as string]: 3 }} className="pk-tl-live"><span className="pk-tl-t data">{f.seal.blockTimeUtc.slice(0, 10)} {f.seal.blockTimeUtc.slice(11, 19)}Z</span><b>First live call sealed</b><span className="data">wd1 · mainnet</span><a href={f.seal.explorer} target="_blank" rel="noopener">{short(f.seal.signature, 6, 4)} ↗</a></li>}
          </Reveal>
          <div className="pk-rules">
            <div className="pk-rulecard">
              <span className="pk-rc-k">The NO CALL rule</span>
              <p>If the rule’s number is inside that ticker’s price-noise floor{f.floorRange ? <> ({f.floorRange.lo.toFixed(1)}–{f.floorRange.hi.toFixed(1)} bps)</> : null}, the call is <b>NO CALL</b>. A small edge is not an edge.</p>
            </div>
            <div className="pk-rulecard">
              <span className="pk-rc-k">The headline switch, stated in advance</span>
              <p>If the forecast beats no baseline, or abstains on more than 70% of rows, lead with the split and the sealed record, not the forecast. Abstain rate {pct1(bt.headline.abstainRate)} · <b>switch {bt.headline.switchApplied ? "applied" : "not applied"}</b>.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 5 — the seal */}
      <section className="pk-slide" id="s5" aria-labelledby="s5-h">
        <Plate n={5} label="The seal" blockId={f.blockId} />
        <div className="pk-in">
          <h2 id="s5-h" className="pk-h2">{f.seal && f.toBellMin !== null ? <>Sealed on Solana <em>{hMin(f.toBellMin)}</em> before the bell.</> : <>Sealed on Solana before the bell, or it does not count.</>}</h2>
          {f.seal && (
            <Reveal className="pk-clock" aria-label={`${f.blockId}: anchor, seal, bell, outcome hour, to scale`}>
              {(() => {
                const A = Date.parse(f.times.A), O = Date.parse(f.times.O) + 3600e3, X = (iso: string) => `${((Date.parse(iso) - A) / (O - A)) * 100}%`;
                const pts = [
                  { at: f.times.A, k: "Anchor", v: `${utcDay(f.times.A)} ${utcHm(f.times.A)} UTC`, cls: "a up" },
                  { at: f.seal.blockTimeUtc, k: "Sealed", v: `${utcHm(f.seal.blockTimeUtc)} UTC · anchor + ${f.seal.sealLagMin} min`, cls: "s down" },
                  { at: f.times.open, k: "Bell", v: `${utcDay(f.times.open)} ${utcHm(f.times.open)} UTC`, cls: "b up r" },
                  { at: f.times.O, k: f.score ? "Read · scored" : "Read · not scored yet", v: `${utcHm(f.times.O)} UTC · bell + 30 min`, cls: "o down r" },
                ];
                return (<>
                  <span className="pk-ck-line pk-ck-before" style={{ width: X(f.times.open) }} />
                  <span className={`pk-ck-line ${f.score ? "pk-ck-after" : "pk-ck-pending"}`} style={{ left: X(f.times.open), width: `calc(${X(f.times.O)} - ${X(f.times.open)})` }} />
                  {pts.map((p) => <span key={p.k} className={`pk-ck-dot pk-ck-${p.cls.split(" ")[0]}`} style={{ left: X(p.at) }} />)}
                  {pts.map((p) => <span key={`l${p.k}`} className={`pk-ck-lab ${p.cls}`} style={{ left: X(p.at) }}><b>{p.k}</b><span className="data">{p.v}</span></span>)}
                </>);
              })()}
            </Reveal>
          )}
          <div className="pk-two pk-two-even">
            {f.seal && (
              <div className="pk-memo">
                <span className="pk-rc-k">The memo, {f.seal.bytes} bytes, signed by desk <span className="data">{short(f.seal.signer)}</span></span>
                <code className="pk-memo-text">{f.seal.memo.split("|").map((p, j, a) => <span key={j}>{p}{j < a.length - 1 ? "|" : ""}<wbr /></span>)}</code>
                <p className="pk-small">Weekend · anchor · rule hash · the call per ticker · sha256 of the call’s JSON, which holds every input. Cohort: <b>{f.seal.cohort.replace("-", " ")}</b> ({f.seal.sealLagMin} min after the anchor; the plan was within 60), still before the bell.</p>
                <a className="btn btn-ghost" href={f.seal.explorer} target="_blank" rel="noopener">Read it on the explorer ↗</a>
              </div>
            )}
            {f.seal && f.callFileSha && (
              <Terminal title="recompute the seal hash" lines={[
                { cmd: `curl -s ${SITE}${f.rawCallPath} | shasum -a 256` },
                { out: `${f.callFileSha}  -`, tone: "hash" },
                { out: `# memo field: sha256:${f.seal.callSha256.slice(0, 16)}…`, tone: "dim" },
                { out: f.callFileSha === f.seal.callSha256 ? "MATCH: the JSON on the site is the JSON on the chain" : "MISMATCH", tone: f.callFileSha === f.seal.callSha256 ? "pass" : "fail" },
              ]} />
            )}
          </div>
        </div>
      </section>

      {/* 6 — the live result */}
      <section className={`pk-slide ${f.score ? "is-scored" : ""}`} id="s6" aria-labelledby="s6-h">
        <Plate n={6} label={f.score ? "The bell · scored" : "The live call"} blockId={f.blockId} />
        <div className="pk-in">
          <h2 id="s6-h" className="pk-h2">
            {sum && sum.called > 0 ? <>{sum.called} calls, <em>{sum.rightWay} the right way.</em> {sum.noCall} NO CALL.</>
              : sum ? <>Six NO CALLs. <em>Then the bell rang.</em></>
              : mc && mc.noCall === mc.total ? <>{mc.total} tickers, {mc.total} NO CALLs. <em>The rule refused small edges.</em></>
              : <>The live call for {f.blockId}.</>}
          </h2>
          <Reveal><FloorStrips f={f} /></Reveal>
          <p className="pk-body pk-foot-note">
            {sum
              ? <>Scored {f.score!.scoredAtUtc.replace("T", " ").replace(/:\d\dZ$/, "")} UTC by <a href={blob("scripts/score.ts")} target="_blank" rel="noopener">scripts/score.ts</a>. NO CALL counts as 0, so its error is the “no move” baseline’s: lower than “back to Friday” on <b>{sum.beatsBackToFriday.k} of {sum.beatsBackToFriday.of}</b>, lower than the unsplit move on <b>{sum.beatsUnsplit.k} of {sum.beatsUnsplit.of}</b>. One weekend proves little; the record is the point.</>
              : <>Not a glitch: in the backtest the rule says NO CALL on <b>{pct1(bt.k6.abstainRate)}</b> of ticker-weekends ({bt.k6.abstained} of {bt.k6.evaluatedRows}). {st === "sealed" ? <>Scoring runs after the outcome hour ({utcHm(f.times.O)} UTC); this slide prints the result from <span className="data">data/calls/{f.blockId}.score.json</span>, whatever it is.</> : null}</>}
          </p>
        </div>
      </section>

      {/* 7 — the record */}
      <section className="pk-slide" id="s7" aria-labelledby="s7-h">
        <Plate n={7} label="The record" blockId={f.blockId} />
        <div className="pk-in">
          <h2 id="s7-h" className="pk-h2">{bt.weekends.evaluated} weekends, replayed. <em>Printed whatever they said.</em></h2>
          <div className="pk-receipts pk-receipts-4">
            <div><span className="pk-k">Return rate κ</span><CountUp className="pk-num" value={k.value} decimals={3} text={k.value.toFixed(3)} /><span className="pk-unit data">[{minus(k.lo.toFixed(2))}, {minus(k.hi.toFixed(2))}] 95% · cannot tell it from 0</span></div>
            <div><span className="pk-k">Error of the deployed rule</span><CountUp className="pk-num" value={mae.deployed} decimals={1} text={mae.deployed.toFixed(1)} /><span className="pk-unit">bps MAE · no move {mae.b0.toFixed(1)} · back to Friday {mae.b1.toFixed(1)} · unsplit {mae.b2.toFixed(1)} · <b>beats none</b></span></div>
            <div><span className="pk-k">Calls made</span><CountUp className="pk-num" value={bt.k6.nonAbstained} text={String(bt.k6.nonAbstained)} /><span className="pk-unit">of {bt.k6.evaluatedRows} ticker-weekends · NO CALL on {pct1(bt.k6.abstainRate)}</span></div>
            <div><span className="pk-k">Direction right</span><CountUp className="pk-num" value={hr.value * 100} decimals={1} text={pct1(hr.value)} /><span className="pk-unit data">[{pct1(hr.lo)}, {pct1(hr.hi)}] on {bt.k6.nonAbstained} calls · in the 80% band {pct1(bt.inBand.pooled.value)} of {bt.inBand.pooled.n}</span></div>
          </div>
          <blockquote className="pk-quote">
            <p>“{String(bt.claim).replace(/(^|[\s(,])-(\d)/g, "$1−$2")}”</p>
            <cite><a href={blob("data/backtest.json")} target="_blank" rel="noopener">data/backtest.json</a> · claim · {bt.bootstrap.resamples.toLocaleString("en-US")} weekend-clustered bootstrap resamples</cite>
          </blockquote>
          <p className="pk-body">So the desk leads with the split and the sealed record, not the forecast, as the frozen rule said it would. <Link href="/method">The full method →</Link></p>
        </div>
      </section>

      {/* 8 — CoinGecko */}
      <section className="pk-slide" id="s8" aria-labelledby="s8-h">
        <Plate n={8} label="Data by CoinGecko API" blockId={f.blockId} />
        <div className="pk-in">
          <h2 id="s8-h" className="pk-h2">Every price on the desk <em>starts as a CoinGecko call.</em></h2>
          <div className="pk-two pk-two-wide">
            <Reveal as="ol" className="pk-endpoints" aria-label="CoinGecko endpoints in the product">
              {ENDPOINTS.map((e, j) => (
                <li key={e.ep} style={{ ["--j" as string]: j }}><code>{e.ep}</code><span>{e.feeds}</span><EndpointLink e={e} /></li>
              ))}
            </Reveal>
            <div className="pk-receipts pk-receipts-col">
              <div><CountUp className="pk-num" value={run3} text={run3.toLocaleString("en-US")} /><span className="pk-unit">requests in fetch run 3 ({f.cg.run3.sixTickers.toLocaleString("en-US")} for the six tickers + {f.cg.run3.mstrx} for a spare), <b>{f.cg.run3.http429} × 429</b></span></div>
              {f.seal && f.seal.fetches.length >= 2 && <div><CountUp className="pk-num" value={f.seal.fetches[0].calls} text={`${f.seal.fetches[0].calls} × ${f.seal.fetches.length}`} /><span className="pk-unit">calls at the seal: fetched twice, {f.fetchGap!.min} min {f.fetchGap!.sec} s apart; the second changed <b>{f.seal.fetches[1].changed}</b> rows</span></div>}
              <div><CountUp className="pk-num" value={f.cg.spikeEndpoints} text={String(f.cg.spikeEndpoints)} /><span className="pk-unit">endpoints proved in the spike, {f.cg.spikeOk}/{f.cg.spikeCalls} OK (<a href={blob("docs/receipts/spike.json")} target="_blank" rel="noopener">receipt</a>)</span></div>
              <div><span className="pk-num pk-num-sm data">{bt.outcomeMeasurementNoise.pooled.medianBps.toFixed(1)} bps</span><span className="pk-unit">median gap between our stitched open price and CoinGecko’s own xStock price</span></div>
            </div>
          </div>
        </div>
      </section>

      {/* 9 — Solana */}
      <section className="pk-slide" id="s9" aria-labelledby="s9-h">
        <Plate n={9} label="Solana, the notary" blockId={f.blockId} />
        <div className="pk-in">
          <h2 id="s9-h" className="pk-h2">A call counts only if <em>Solana says it came first.</em></h2>
          <div className="pk-two pk-two-even">
            <div className="pk-memos">
              <span className="pk-rc-k">Four memo formats, one program (Memo)</span>
              <ul>
                <li><code>wd1|…</code><span>the desk’s call: weekend, anchor, rule, per-ticker call, sha256</span></li>
                <li><code>wd1rule|…</code><span>the rule’s hash, before it ran</span></li>
                <li><code>wd1rec|…</code><span>the backtest’s hash, bound to the rule</span></li>
                <li><code>wd1u|…</code><span>a reader’s own up / flat / down, from <Link href="/seal">/seal</Link></span></li>
              </ul>
              <span className="pk-rc-k">What the scorer checks</span>
              <ul className="pk-checks">
                <li>signed by the desk (the fee payer)</li><li>landed before the bell (blockTime)</li><li>sha256 of the call JSON = the memo’s</li><li>first seal per weekend counts</li><li>after anchor + 60 min: “later information” cohort</li>
              </ul>
            </div>
            <div className="pk-receipt-list">
              <span className="pk-rc-k">On chain now</span>
              {f.seal && <a className="pk-rcpt is-main" href={f.seal.explorer} target="_blank" rel="noopener"><b>mainnet</b><span>the {f.blockId} call</span><span className="data">{short(f.seal.signature, 8, 6)}</span></a>}
              <a className="pk-rcpt" href={f.explorerTx(f.rule.signature, "devnet")} target="_blank" rel="noopener"><b>devnet</b><span>the rule’s hash</span><span className="data">{short(f.rule.signature, 8, 6)}</span></a>
              <a className="pk-rcpt" href={f.explorerTx(f.recordReceipt.signature, "devnet")} target="_blank" rel="noopener"><b>devnet</b><span>the backtest record</span><span className="data">{short(f.recordReceipt.signature, 8, 6)}</span></a>
              {f.rehearsal && <a className="pk-rcpt" href={f.explorerTx(f.rehearsal.signature, "devnet")} target="_blank" rel="noopener"><b>devnet</b><span>{f.rehearsal.blockId} rehearsal, late by design</span><span className="data">{short(f.rehearsal.signature, 8, 6)}</span></a>}
              <p className="pk-small">Every page reads the chain; no wallet is needed to check anything. <Link href="/ledger">The ledger →</Link></p>
            </div>
          </div>
        </div>
      </section>

      {/* 10 — next */}
      <section className="pk-slide" id="s10" aria-labelledby="s10-h">
        <Plate n={10} label="Next Sunday" blockId={f.blockId} />
        <div className="pk-in">
          <h2 id="s10-h" className="pk-h2">Every Sunday at 22:00 UTC, <em>another sheet on the roll.</em></h2>
          <figure className="pk-strip" aria-label={`The record so far: ${web.weekends.length} weekends replayed by the frozen rule${f.seal ? `, then ${f.blockId} sealed on mainnet` : ""}, then the Sundays to come`}>
            <div className="pk-strip-cells">
              {web.weekends.map((w) => {
                const calls = Object.values(w.items).filter((it) => it.status === "call").length;
                return <span key={w.id} className={`pk-cell ${calls ? "" : "is-nc"}`} style={{ ["--h" as string]: calls / f.tickers.length }} title={`${w.id}: ${calls} of ${f.tickers.length} called`} />;
              })}
              {f.seal && <span className="pk-cell is-sealed" title={`${f.blockId}: sealed on mainnet, ${mc ? mc.total - mc.noCall : 0} called`}><b>{f.blockId.slice(5)}</b></span>}
              {[0, 1, 2].map((j) => <span key={j} className="pk-cell is-next" />)}
            </div>
            <figcaption className="pk-strip-cap">
              <span>{web.weekends[0].id} → {web.weekends.at(-1)!.id}: one column per weekend, its height = tickers called (of {f.tickers.length}), replayed by the frozen rule</span>
              {f.seal && <span className="pk-strip-live">{f.blockId}: sealed on mainnet</span>}
              <span className="pk-strip-next">next Sundays</span>
            </figcaption>
          </figure>
          <Reveal as="ol" className="pk-next">
            <li style={{ ["--j" as string]: 0 }}><b>Seal inside the hour.</b>{f.seal ? <> The {f.blockId} seal landed {f.seal.sealLagMin} min after the anchor, so it sits in the later-information cohort. The planned window is the first 60 minutes.</> : null}</li>
            <li style={{ ["--j" as string]: 1 }}><b>Grow the record.</b> κ’s interval [{minus(k.lo.toFixed(2))}, {minus(k.hi.toFixed(2))}] spans 0 at {bt.kappa.weekends} weekends. Each sealed weekend adds {bt.kappa.tickers} scored rows, by the same frozen rule.</li>
            <li style={{ ["--j" as string]: 2 }}><b>Let readers call against the desk.</b> <Link href="/seal">/seal</Link> signs a reader’s up / flat / down on Solana; <Link href="/ledger">/ledger</Link> scores it from the chain.</li>
            <li style={{ ["--j" as string]: 3 }}><b>Price a holding.</b> <Link href="/me">/me</Link> turns the call’s band into dollars for any wallet’s xStocks; no band, no dollar figure.</li>
          </Reveal>
        </div>
      </section>

      {/* 11 — close */}
      <section className="pk-slide pk-close" id="s11" aria-labelledby="s11-h">
        <Plate n={11} label="Check it yourself" blockId={f.blockId} />
        <div className="pk-in pk-cover-grid">
          <div>
            <h2 id="s11-h" className="pk-h1 pk-h1-close">The desk can be wrong. <em>It can’t be edited.</em></h2>
            <p className="pk-lede">The rule’s hash went on Solana before it ran on real data; the call went on Solana before the bell; the score comes from the chain and CoinGecko, after. Check any of it in a minute.</p>
            <div className="pk-cta">
              <Link className="btn" href="/judge">The 60-second check</Link>
              <a className="btn btn-ghost" href={SITE}>Live desk ↗</a>
              <a className="btn btn-ghost" href={REPO} target="_blank" rel="noopener">GitHub ↗</a>
              <a className="btn btn-ghost" href={blob(VERIFY_RECEIPT)} target="_blank" rel="noopener">Verifier receipt ↗</a>
            </div>
          </div>
          <SealCard f={f} />
        </div>
      </section>
    </Deck>
  );
}
