import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseRule } from "../../lib/ruleConstants";
import { bt, explorerTx, receipts, web } from "../../web/data";

export const metadata: Metadata = { title: "Method — the frozen rule and its backtest", description: "RULE.md v1, its hash and devnet pre-registration, β dark vs open, κ with intervals, the timing curve, baselines, exclusions and what we got wrong. Data by CoinGecko API." };

const neg = (x: string) => x.replace(/^-/, "−");
const f2 = (x: number) => neg(x.toFixed(2)), f3 = (x: number) => neg(x.toFixed(3));
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const ci = (iv: { value: number; lo: number; hi: number }, f = f2) => `${f(iv.value)} [${f(iv.lo)}, ${f(iv.hi)}]`;
const sg = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}`;

function flatten(o: any, p = ""): [string, string][] {
  if (o === null || typeof o !== "object" || Array.isArray(o)) return [[p, Array.isArray(o) ? o.join(", ") : String(o)]];
  return Object.entries(o).flatMap(([k, v]) => flatten(v, p ? `${p}.${k}` : k));
}

/** Dot-and-interval chart: one row per label, one or two series. */
function IntervalChart({ rows, lo, hi, zero = 0, fmt = f2, legend }: { rows: { label: string; a: { value: number; lo: number; hi: number }; b?: { value: number; lo: number; hi: number } }[]; lo: number; hi: number; zero?: number; fmt?: (x: number) => string; legend: [string, string?] }) {
  const W = 640, L = 80, R = 24, rowH = 34, H = rows.length * rowH + 40;
  const X = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - R);
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let t = Math.ceil((lo - zero) / step) * step + zero; t <= hi + 1e-9; t += step) ticks.push(Math.abs(t) < 1e-9 ? 0 : +t.toFixed(6));
  return (
    <>
    <div className="mini-legend" aria-hidden="true"><span><i className="dot-a" /> {legend[0]}</span>{legend[1] && <span><i className="dot-b" /> {legend[1]}</span>}<span className="muted">lines: 95% interval</span></div>
    <svg className="mini" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${legend.join(" vs ")} by ticker with 95% intervals`}>
      <line x1={X(zero)} x2={X(zero)} y1="8" y2={H - 28} className="zero" />
      {ticks.map((t) => <text key={t} x={X(t)} y={H - 10} textAnchor="middle">{fmt(t)}</text>)}
      {rows.map((r, i) => {
        const y = 22 + i * rowH;
        return (
          <g key={r.label}>
            <text x="8" y={y + 5}>{r.label}</text>
            <line x1={X(r.a.lo)} x2={X(r.a.hi)} y1={y - 5} y2={y - 5} className="ci" />
            <circle cx={X(r.a.value)} cy={y - 5} r="5" className="pt" />
            {r.b && <><line x1={X(r.b.lo)} x2={X(r.b.hi)} y1={y + 7} y2={y + 7} className="ci-open" /><circle cx={X(r.b.value)} cy={y + 7} r="5" className="pt-open" /></>}
          </g>
        );
      })}
    </svg>
    </>
  );
}

function TimingChart({ curve }: { curve: { hoursBeforeO: number; n: number; medianShare: number; q25: number; q75: number }[] }) {
  const W = 640, H = 240, L = 44, R = 16, T = 16, B = 34;
  const pts = [...curve].sort((a, b) => b.hoursBeforeO - a.hoursBeforeO);
  const hmax = pts[0].hoursBeforeO;
  const X = (h: number) => L + ((hmax - h) / hmax) * (W - L - R);
  const ylo = Math.min(-0.2, ...pts.map((p) => p.q25)), yhi = Math.max(1.05, ...pts.map((p) => p.q75));
  const Y = (v: number) => T + ((yhi - v) / (yhi - ylo)) * (H - T - B);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${X(p.hoursBeforeO).toFixed(1)} ${Y(p.medianShare).toFixed(1)}`).join(" ");
  const band = pts.map((p, i) => `${i ? "L" : "M"}${X(p.hoursBeforeO).toFixed(1)} ${Y(p.q75).toFixed(1)}`).join(" ") + " " + [...pts].reverse().map((p) => `L${X(p.hoursBeforeO).toFixed(1)} ${Y(p.q25).toFixed(1)}`).join(" ") + " Z";
  return (
    <svg className="mini" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Median share of the Monday snap realised by each hour from the anchor to the outcome hour">
      <path d={band} fill="rgba(31,95,139,.12)" />
      <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} className="zero" />
      <line x1={L} x2={W - R} y1={Y(1)} y2={Y(1)} className="ax" />
      <text x={L - 6} y={Y(1) + 4} textAnchor="end">1</text><text x={L - 6} y={Y(0) + 4} textAnchor="end">0</text>
      <path d={d} className="curve" />
      {pts.filter((p) => p.hoursBeforeO % 4 === 0 || p.hoursBeforeO === 1).map((p) => <text key={p.hoursBeforeO} x={X(p.hoursBeforeO)} y={H - 10} textAnchor="middle">{p.hoursBeforeO === 0 ? "O" : `−${p.hoursBeforeO}h`}</text>)}
    </svg>
  );
}

export default function MethodPage() {
  const ruleText = readFileSync(join(process.cwd(), "RULE.md"), "utf8");
  const rule = parseRule(ruleText);
  const consts = flatten(rule.constants);
  const T = web.tickers;
  const bd = bt.betaDarkVsOpen.perTicker, pk = bt.perTickerKappa.perTicker;
  const dp = bt.deployedPolicy, mb = bt.modelBeforeAbstainGate, cn = bt.conditionalNonAbstained;
  const rob = bt.robustness;
  const vs = bt.volumeShareByQuote.perTicker;

  return (
    <>
      <section className="hero" style={{ paddingBottom: 0 }}>
        <p className="eyebrow">Rule v1 · sha256 {rule.sha256.slice(0, 16)}… · {bt.weekends.evaluated} evaluated weekends · seed {bt.bootstrap.seed}</p>
        <h1 style={{ fontSize: "clamp(40px, 5vw, 64px)" }}>The method, and what it found</h1>
        <p className="hero-sub">One rule, frozen before any real-data call, runs the backtest, the live call and the offline verifier. Every figure below is printed by <code>scripts/backtest.ts</code> into <a href="/raw/backtest.json">data/backtest.json</a>, whatever it came out as.</p>
      </section>

      <section className="sheet" aria-labelledby="m-claim">
        <div className="sheet-h"><h2 id="m-claim">The claim</h2><span className="note">pre-stated form, frozen with the rule</span></div>
        <p className="claim">{String(bt.claim).replace(/\.$/, "").replace(/(^|[\s(\[,])-(\d)/g, "$1−$2")}.</p>
        <div className="plain"><b>In plain English.</b> Over {bt.weekends.evaluated} weekends, the part of the weekend move that SOL explains is small, and we cannot yet tell whether Monday&apos;s open gives the weekend move back (κ may be 0). The rule&apos;s calls beat {bt.headline.beatsNone ? "none" : "some"} of the three simple baselines, and it says NO CALL on {pct(bt.headline.abstainRate)} of ticker-weekends. So the desk leads with the split and the sealed record, not the forecast.</div>
        <div className="prose">
          <p>The model: the open snap S (bps from the Sunday 22:00 UTC anchor to the first clean hour ≥ 30 min after the open) is fitted on the weekend move split in two, <b>s</b> = β_dark × the SOL move (the SOL-explained part) and the rest: S = â·s + ĉ·rest. The return rate is <b>κ = −â</b>: the share of the SOL-explained move that the open gives back (κ_rest = −ĉ for the rest). Intervals are {bt.bootstrap.interval}, clustered by weekend, {bt.bootstrap.resamples.toLocaleString("en")} resamples, seed {bt.bootstrap.seed}.</p>
          <p>Headline rule (frozen): {bt.headline.rule}. Result: deployed beats no move <b>{String(bt.headline.deployedBeatsB0)}</b>, beats unsplit <b>{String(bt.headline.deployedBeatsB2)}</b>, abstain {pct(bt.headline.abstainRate)} → <b>switch applied</b>: lead with {bt.headline.lead}.</p>
        </div>
        <div className="cols" style={{ marginTop: 12 }}>
          <div className="cell"><div className="k"><span className="lc">κ</span> (SOL-explained)</div><div className="big">{f2(bt.kappa.kappa.value)}<small className="nw"> [{f2(bt.kappa.kappa.lo)}, {f2(bt.kappa.kappa.hi)}]</small></div><p>n = {bt.kappa.n} ticker-weekends, {bt.kappa.weekends} weekends.</p></div>
          <div className="cell"><div className="k"><span className="lc">κ_rest</span></div><div className="big">{f2(bt.kappa.kappaRest.value)}<small className="nw"> [{f2(bt.kappa.kappaRest.lo)}, {f2(bt.kappa.kappaRest.hi)}]</small></div><p>{bt.kappa.scope}.</p></div>
          <div className="cell"><div className="k">Hit rate (calls made)</div><div className="big">{pct(bt.hitRateNonAbstained.value)}</div><p>[{pct(bt.hitRateNonAbstained.lo)}, {pct(bt.hitRateNonAbstained.hi)}] on {bt.k6.nonAbstained} calls; abstain {pct(bt.k6.abstainRate)} ({bt.k6.abstained} of {bt.k6.evaluatedRows}).</p></div>
          <div className="cell"><div className="k">80% band coverage</div><div className="big">{pct(bt.inBand.pooled.value)}</div><p>[{pct(bt.inBand.pooled.lo)}, {pct(bt.inBand.pooled.hi)}], n = {bt.inBand.pooled.n}; nominal {pct(bt.inBand.nominal)}. {bt.inBand.unbanded.n} rows had no band yet.</p></div>
        </div>
      </section>

      <section className="sheet" aria-labelledby="m-base">
        <div className="sheet-h"><h2 id="m-base">Against the baselines</h2><span className="note">mean absolute error, bps · paired weekend bootstrap of the difference</span></div>
        <div className="tscroll">
          <table className="t">
            <thead><tr><th>Set</th><th>n</th><th>Rule</th><th>No move (B0)</th><th>Back to Friday (B1)</th><th>Unsplit (B2)</th><th>Rule − B0</th><th>Rule − B1</th><th>Rule − B2</th></tr></thead>
            <tbody>
              {[["Deployed policy (NO CALL = 0)", dp, "deployed"], ["Model before the abstain gate", mb, "model"], ["Only where a call was made", cn, "model"]].map(([label, s, key]: any) => (
                <tr key={label}><td>{label}</td><td className="data">{s.n}</td><td className="data">{s.mae[key].toFixed(1)}</td><td className="data">{s.mae.b0.toFixed(1)}</td><td className="data">{s.mae.b1.toFixed(1)}</td><td className="data">{s.mae.b2.toFixed(1)}</td>
                  {(["b0", "b1", "b2"] as const).map((b) => <td key={b} className="data">{sg(s.diffVs[b].value)} [{sg(s.diffVs[b].lo)}, {sg(s.diffVs[b].hi)}]{s.diffVs[b].beats ? " beats" : s.diffVs[b].loses ? " loses" : ""}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="caption">A negative difference means the rule erred less. &ldquo;beats&rdquo; / &ldquo;loses&rdquo; only when the interval excludes 0. B0: S = 0. B1: S = −R (all of the weekend move reverses). B2: S = b̂₂·R (one slope, the move not split).</p>
      </section>

      <section className="sheet" aria-labelledby="m-beta">
        <div className="sheet-h"><h2 id="m-beta"><span className="lc">β</span> dark vs <span className="lc">β</span> open — what we got wrong</h2><span className="note">{bt.betaDarkVsOpen.scope}</span></div>
        <p className="prose">{bt.betaDarkVsOpen.reading}</p>
        <IntervalChart rows={T.map((t) => ({ label: t, a: bd[t].dark, b: bd[t].open }))} lo={-0.1} hi={0.5} legend={["β_dark (weekend)", "β_open (NYSE hours)"]} />
        <p className="caption">{bt.betaDarkVsOpen.windows}</p>
      </section>

      <section className="sheet" aria-labelledby="m-pk">
        <div className="sheet-h"><h2 id="m-pk"><span className="lc">κ</span> per ticker</h2><span className="note">{bt.perTickerKappa.scope}</span></div>
        <IntervalChart rows={T.map((t) => ({ label: t, a: pk[t].kappa, b: pk[t].kappaRest }))} lo={-3.5} hi={3.5} legend={["κ", "κ_rest"]} />
        <p className="caption"><b>Multiplicity:</b> {bt.perTickerKappa.note}</p>
        <div className="tscroll" style={{ marginTop: 10 }}>
          <table className="t">
            <thead><tr><th>Ticker</th><th>Weight in pooled <span className="lc">κ</span></th><th><span className="lc">σ</span> (bps)</th><th><span className="lc">κ</span></th><th><span className="lc">κ_rest</span></th><th>In band</th><th>USDC/USDT volume share</th></tr></thead>
            <tbody>{T.map((t) => (
              <tr key={t}><td><b>{t}</b></td><td className="data">{pct(bt.kappa.weightShare[t])}</td><td className="data">{bt.kappa.sigmaBps[t].toFixed(0)}</td><td className="data">{ci(pk[t].kappa)}</td><td className="data">{ci(pk[t].kappaRest)}</td>
                <td className="data">{bt.inBand.perTicker[t] ? `${pct(bt.inBand.perTicker[t].coverage)} (n ${bt.inBand.perTicker[t].n})` : "—"}</td>
                <td className="data">{vs[t] ? pct((vs[t].USDC ?? 0) + (vs[t].USDT ?? 0)) : "—"}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="sheet" aria-labelledby="m-time">
        <div className="sheet-h"><h2 id="m-time">When the snap happens</h2><span className="note">{bt.timing.scope} · {bt.timing.rowsUsed} rows</span></div>
        <TimingChart curve={bt.timing.curve} />
        <p className="caption">{bt.timing.note}</p>
      </section>

      <section className="sheet" aria-labelledby="m-rob">
        <div className="sheet-h"><h2 id="m-rob">Robustness</h2><span className="note">the same κ fit on other cuts</span></div>
        <div className="tscroll">
          <table className="t">
            <thead><tr><th>Cut</th><th>n</th><th><span className="lc">κ</span></th><th><span className="lc">κ_rest</span></th></tr></thead>
            <tbody>
              <tr><td>Headline (USDC/USDT pools)</td><td className="data">{bt.kappa.n}</td><td className="data">{ci(bt.kappa.kappa)}</td><td className="data">{ci(bt.kappa.kappaRest)}</td></tr>
              <tr><td>Fresh prices only (no carried hour at F, A or O)</td><td className="data">{rob.freshOnly.n}</td><td className="data">{ci(rob.freshOnly.kappa)}</td><td className="data">{ci(rob.freshOnly.kappaRest)}</td></tr>
              <tr><td>Outcome hour not substituted</td><td className="data">{rob.outcomeNotSubstituted.n}</td><td className="data">{ci(rob.outcomeNotSubstituted.kappa)}</td><td className="data">{ci(rob.outcomeNotSubstituted.kappaRest)}</td></tr>
              <tr><td>{rob.solQuotedSeries.label}</td><td className="data">{rob.solQuotedSeries.kappa.n}</td><td className="data">{ci(rob.solQuotedSeries.kappa.kappa)}</td><td className="data">{ci(rob.solQuotedSeries.kappa.kappaRest)}</td></tr>
              <tr><td>With an intercept ({rob.intercept.interceptBps.value.toFixed(1)} bps [{rob.intercept.interceptBps.lo.toFixed(1)}, {rob.intercept.interceptBps.hi.toFixed(1)}])</td><td className="data">{rob.intercept.n}</td><td className="data">{ci(rob.intercept.kappa)}</td><td className="data">{ci(rob.intercept.kappaRest)}</td></tr>
              {(["EST", "EDT"] as const).map((s) => rob.season[s] && <tr key={s}><td>{s} weekends only</td><td className="data">{rob.season[s].n}</td><td className="data">{ci(rob.season[s].kappa)}</td><td className="data">{ci(rob.season[s].kappaRest)}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p className="caption">Outcome measurement noise: the stitched P(O) sits a median {bt.outcomeMeasurementNoise.pooled.medianBps.toFixed(1)} bps (p90 {bt.outcomeMeasurementNoise.pooled.p90Bps.toFixed(1)}) from CoinGecko&apos;s own xStock price at O.</p>
      </section>

      <section className="sheet" aria-labelledby="m-exc">
        <div className="sheet-h"><h2 id="m-exc">Exclusions</h2><span className="note">{bt.exclusions.note}</span></div>
        <div className="tscroll">
          <table className="t">
            <thead><tr><th>Ticker</th><th>Weekends</th><th>Evaluated</th><th>Before data</th><th>Warm-up</th><th>Data quality</th><th>Outcome unavailable</th><th>Gated rate</th></tr></thead>
            <tbody>{T.map((t) => { const e = bt.exclusions.perTicker[t]; return (
              <tr key={t}><td><b>{t}</b></td><td className="data">{e.tickerWeekends}</td><td className="data">{e.evaluated}</td><td className="data">{e["pre-data"]}</td><td className="data">{e["warm-up"]}</td><td className="data">{e["data-quality"]}</td><td className="data">{e["outcome-unavailable"]}</td><td className="data">{pct(e.gatedRate)}</td></tr>
            ); })}</tbody>
          </table>
        </div>
      </section>

      <section className="sheet" aria-labelledby="m-wrong">
        <div className="sheet-h"><h2 id="m-wrong">What we got wrong (dated)</h2><span className="note">kept, not deleted</span></div>
        <ul className="prose" style={{ paddingLeft: 20 }}>
          <li><b>2026-12-12 · the premise.</b> The plan assumed the weekend move is mostly SOL beta. Measured: β_dark is below β_open on 5 of 6 tickers, so the SOL-explained part s is small. Reported above as measured.</li>
          <li><b>2026-12-12 · the forecast.</b> The deployed call beats none of the three baselines and abstains on {pct(bt.k6.abstainRate)} of ticker-weekends. The pre-stated headline switch fired: the site leads with the decomposition and the sealed record, not the forecast.</li>
          <li><b>2026-12-12 · the band.</b> The 80% band covered {pct(bt.inBand.pooled.value)} of outcomes: narrower than it claims.</li>
          <li><b>2026-12-12 · a look-ahead, caught before the freeze.</b> The first stitcher&apos;s single-candle spike test looked at the next candle, one hour past the anchor. The frozen rule truncates the stitch at the anchor before any gate runs (RULE.md §1, &ldquo;Information cutoff&rdquo;).</li>
        </ul>
      </section>

      <section className="sheet" aria-labelledby="m-rule">
        <div className="sheet-h"><h2 id="m-rule">The rule, frozen</h2><span className="note"><a href="/raw/RULE.md">RULE.md</a> · <a href="/raw/kappa-inputs.csv">kappa-inputs.csv</a> (recompute κ in a spreadsheet)</span></div>
        <div className="cols">
          <div className="cell"><div className="k">sha256 of RULE.md</div><p className="data" style={{ wordBreak: "break-all" }}>{rule.sha256}</p></div>
          <div className="cell"><div className="k">First commit · push (GitHub server time)</div><p className="data">{receipts.rule.firstCommit.slice(0, 7)} · {receipts.rule.pushedAtUtc}</p></div>
          <div className="cell"><div className="k">Devnet memo wd1rule</div><p className="data"><a href={explorerTx(receipts.rule.signature, "devnet")} target="_blank" rel="noopener">{receipts.rule.signature.slice(0, 22)}…</a></p><p>{receipts.rule.blockTimeUtc}</p></div>
          <div className="cell"><div className="k">Devnet memo wd1rec (this backtest)</div><p className="data"><a href={explorerTx(receipts.record.signature, "devnet")} target="_blank" rel="noopener">{receipts.record.signature.slice(0, 22)}…</a></p><p>backtest.json sha256 {web.backtestSha256.slice(0, 12)}…</p></div>
        </div>
        <details style={{ marginTop: 14 }}>
          <summary className="display" style={{ cursor: "pointer", fontSize: 20, minHeight: 44, display: "flex", alignItems: "center" }}>Every constant ({consts.length}), parsed from RULE.md</summary>
          <div className="tscroll"><table className="t"><tbody>{consts.map(([k, v]) => <tr key={k}><td className="data">{k}</td><td className="data">{v}</td></tr>)}</tbody></table></div>
        </details>
      </section>

      <section className="sheet" aria-labelledby="m-cg">
        <div className="sheet-h"><h2 id="m-cg">The CoinGecko calls behind each number</h2><span className="note">Data by CoinGecko API · Pro base pro-api.coingecko.com/api/v3</span></div>
        <div className="tscroll">
          <table className="t">
            <thead><tr><th>Number</th><th>Call</th></tr></thead>
            <tbody>
              <tr><td>P(F), P(A), P(O), weekend move R, snap S, pool volume</td><td className="data">GET /onchain/networks/solana/pools/&#123;pool&#125;/ohlcv/hour?aggregate=1&amp;currency=usd&amp;token=&#123;mint&#125;&amp;before_timestamp=…</td></tr>
              <tr><td>Which pools (quote, reserve, DEX)</td><td className="data">GET /onchain/networks/solana/tokens/&#123;mint&#125;/pools</td></tr>
              <tr><td>The Solana mint of each xStock</td><td className="data">GET /rwas/&#123;id&#125;?tokens=true</td></tr>
              <tr><td>SOL(t), the SOL move, β_dark, s</td><td className="data">GET /coins/solana/market_chart/range?vs_currency=usd</td></tr>
              <tr><td>CoinGecko&apos;s price at the anchor, outcome noise</td><td className="data">GET /coins/&#123;{Object.values(web.coinIds).filter(Boolean).join("|")}&#125;/market_chart/range</td></tr>
            </tbody>
          </table>
        </div>
        <p className="caption">Recorded into the committed fixture <span className="data">{bt.fixture.path}</span> (sha256 {bt.fixture.sha256.slice(0, 12)}…, cut {bt.fixture.cutAtUtc}, last block {bt.fixture.lastBlock}). <code>pnpm verify</code> recomputes every number above from it with no network.</p>
      </section>
    </>
  );
}
