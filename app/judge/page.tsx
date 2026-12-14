import type { Metadata } from "next";
import Link from "next/link";
import { CountUp, Reveal, Terminal } from "../../web/Motion";
import MiniTrace from "../../web/MiniTrace";
import { SealCard, hMin, memoCalls, sealState, short, utcDay, utcHm } from "../../web/PitchParts";
import { REPO, SITE, blob, pct1, pitchFacts, tree, usdM, VERIFY_RECEIPT } from "../../web/pitch-data";
import { codeSpans } from "../../web/pitch-core";
import "../showcase.css";
import "./judge.css";

export const metadata: Metadata = {
  title: "For judges — check the desk in three clicks",
  description: "A judge's guide to Weekend Desk: a 60-second path that proves the core claim, each Long Tail judging criterion mapped to clickable evidence, exact commands to verify the seal yourself, and the README's honest limits. Data by CoinGecko API.",
};

const LISTING = "https://superteam.fun/earn/hackathon/long-tail/";
type Ev = { kind: "live" | "repo" | "chain"; href: string; label: string; note: string };

function Evidence({ items }: { items: Ev[] }) {
  return (
    <ul className="jg-ev">
      {items.map((e) => {
        const ext = !e.href.startsWith("/");
        return (
          <li key={e.href + e.label}>
            <span className={`jg-tag jg-${e.kind}`}>{e.kind}</span>
            {ext ? <a href={e.href} target="_blank" rel="noopener">{e.label} ↗</a> : <Link href={e.href}>{e.label}</Link>}
            <span className="jg-ev-note">{e.note}</span>
          </li>
        );
      })}
    </ul>
  );
}
const Md = ({ s }: { s: string }) => <>{codeSpans(s).map((p, i) => (p.code ? <code key={i}>{p.text}</code> : <span key={i}>{p.text}</span>))}</>;

export default function JudgePage() {
  const f = pitchFacts();
  const bt = f.bt, st = sealState(f);
  const s = f.seal;
  const mc = s ? memoCalls(s.memo) : null;
  const run3 = f.cg.run3.sixTickers + f.cg.run3.mstrx;
  const v = f.verify;
  const models = f.record?.call?.items.map((i) => Math.abs(i.model)) ?? [];
  const pick = (re: RegExp) => v.lines.filter((l) => re.test(l));
  const verifyLines = [
    ...pick(/^PASS {2}backtest recomputed from the fixture/),
    ...pick(/^PASS {2}devnet wd1rec record memo: backtest sha256/),
    ...pick(/^PASS {2}mainnet /),
  ];

  const ex = f.example;
  const criteria: { id: string; name: string; quote: string; claim: React.ReactNode; ev: Ev[]; fig?: React.ReactNode }[] = [
    {
      id: "c-use", name: "Usefulness", quote: "A real problem for a specific user. Would someone use it next week?",
      claim: <>Someone holding an xStock over a weekend gets one reading before Monday’s open: the weekend move split into SOL’s part and the rest, a sealed call, and on <Link href="/me">/me</Link> the call’s band in dollars for their own wallet. When the edge is inside price noise the desk says NO CALL, as it did on {pct1(bt.k6.abstainRate)} of backtest rows.</>,
      ev: [
        { kind: "live", href: "/", label: `/ · the call for ${utcDay(f.times.open)}`, note: "seal status, the six tickers, the replay roll, in-browser verify" },
        { kind: "live", href: "/me", label: "/me · my exposure", note: "any Solana wallet’s xStocks × the call’s band (CoinGecko wallet balances)" },
        { kind: "live", href: "/weekends", label: `/weekends · ${f.evaluatedWeekends} weekends`, note: "scrub every replayed weekend; jump chips chosen by rule" },
        { kind: "live", href: "/seal", label: "/seal · call it yourself", note: "sign your own up / flat / down on Solana before the bell" },
      ],
    },
    {
      id: "c-cg", name: "CoinGecko data at work", quote: "The data drives the product, and it’s used well.",
      claim: <>The weekend price series is stitched from CoinGecko’s hourly pool OHLCV across <b>{f.pools} pools</b> (<b>{f.candles.toLocaleString("en-US")}</b> candles); SOL’s leg is CoinGecko’s SOL series; each xStock’s own CoinGecko price checks the stitching; <Link href="/me">/me</Link> reads CoinGecko wallet balances. Fetch run 3: <b>{run3.toLocaleString("en-US")}</b> requests, <b>{f.cg.run3.http429}</b> × 429.</>,
      ev: [
        { kind: "repo", href: `${REPO}${f.anchors.coingecko}`, label: "README · How CoinGecko API is used", note: "seven endpoints, each with the line that calls it" },
        { kind: "live", href: "/method#m-cg", label: "/method · the calls behind each number", note: "endpoint per figure on the site" },
        { kind: "repo", href: blob("scripts/fetch.ts"), label: "scripts/fetch.ts", note: "rwas → pools → hourly OHLCV → SOL and coin series" },
        { kind: "repo", href: blob("lib/stitch.ts"), label: "lib/stitch.ts", note: "many pools → one hourly series per ticker" },
        { kind: "repo", href: blob("docs/receipts/spike.json"), label: "docs/receipts/spike.json", note: `${f.cg.spikeEndpoints} endpoints, ${f.cg.spikeOk}/${f.cg.spikeCalls} OK` },
      ],
    },
    {
      id: "c-exec", name: "Execution", quote: "It works end to end, and a judge can run it from the README.",
      claim: <>No API key is needed to run the site, the backtest or the verifier: the inputs are committed. Clone to first page took <b>{f.bench.cloneToFirstPageSec} s</b>; the backtest re-derives <span className="data">data/backtest.json</span> byte for byte ({f.bench.backtestSec} s); the offline verifier passed <b>{v.summary?.passed ?? "—"}</b> checks with <b>{v.summary?.failed ?? "—"}</b> failures, including the live mainnet seal.</>,
      ev: [
        { kind: "repo", href: `${REPO}${f.anchors.start}`, label: "README · Getting Started", note: "install, dev, the run matrix" },
        { kind: "repo", href: blob(f.bench.file), label: f.bench.file, note: `measured ${f.bench.at.slice(0, 10)}` },
        { kind: "repo", href: blob(VERIFY_RECEIPT), label: VERIFY_RECEIPT, note: "pnpm verify, verbatim" },
        { kind: "repo", href: tree("tests"), label: "tests/", note: "Vitest: rule, scorer, seal, stitching, hardening" },
      ],
    },
    {
      id: "c-sol", name: "Solana integration", quote: "Meaningful use of Solana: onchain data, wallets, payments, programs, Actions or Blinks.",
      claim: <>The Memo program is the notary. The rule’s hash, the backtest’s hash and the live call are transactions; the scorer accepts a call only if the desk signed it and its block time is before the bell. Readers sign their own calls from any Wallet Standard wallet; every page reads the chain, no wallet needed to check.</>,
      ev: [
        ...(s ? [{ kind: "chain" as const, href: s.explorer, label: `mainnet · the ${f.blockId} call`, note: `${short(s.signature, 6, 6)} · slot ${s.slot}` }] : []),
        { kind: "chain", href: f.explorerTx(f.rule.signature, "devnet"), label: "devnet · the rule’s hash", note: `wd1rule · ${f.rule.blockTimeUtc.slice(0, 16).replace("T", " ")} UTC` },
        { kind: "chain", href: f.explorerTx(f.recordReceipt.signature, "devnet"), label: "devnet · the backtest record", note: `wd1rec · ${f.recordReceipt.blockTimeUtc.slice(0, 16).replace("T", " ")} UTC` },
        { kind: "live", href: "/ledger", label: "/ledger", note: "every desk and reader memo, read from the chain" },
        { kind: "repo", href: blob("lib/score.ts"), label: "lib/score.ts", note: "signer, timing, hash and duplicate rules" },
      ],
    },
    {
      id: "c-design", name: "Design and demo", quote: "Clear UX and a clear 3-minute story.",
      claim: <>One picture runs through every page: a chart recorder whose pen is steel blue while the NYSE is shut and vermilion from the bell. The deck tells the story in eleven sheets.</>,
      ev: [
        { kind: "live", href: "/pitch", label: "/pitch · the deck", note: "← → or swipe; ?s=N links to a slide; prints to PDF" },
        { kind: "live", href: "/", label: "/ · the roll", note: "the pen change at the real bell timestamp" },
        { kind: "repo", href: blob("docs/broll.gif"), label: "docs/broll.gif", note: "the /weekends replay, recorded from the live site" },
      ],
      fig: (
        <figure className="jg-fig">
          <MiniTrace w={ex.weekend} tk={ex.ticker} className="mini-trace jg-trace" />
          <figcaption className="data">{ex.ticker} {ex.weekend.id}, from the committed series: steel blue while the NYSE is shut, vermilion from the bell (replayed, not sealed at the time)</figcaption>
        </figure>
      ),
    },
    {
      id: "c-lens", name: "Track lens · Analytics, Data & Media", quote: "Is the insight original and accurate, and would people share it?",
      claim: <>The insight is the split: how much of a weekend xStock move SOL explains, and whether Monday gives the rest back. It is published with its negative result (“{String(bt.claim).replace(/(^|[\s(,])-(\d)/g, "$1−$2")}”) and a share card rendered from the same data.</>,
      ev: [
        { kind: "live", href: "/method#m-claim", label: "/method · the claim and its interval", note: `${bt.bootstrap.resamples.toLocaleString("en-US")} weekend-clustered resamples` },
        { kind: "live", href: "/api/og/latest", label: "/api/og/latest · share card", note: "1200 × 630, drawn from the latest weekend" },
        { kind: "repo", href: `${REPO}${f.anchors.wrong}`, label: "README · What we got wrong", note: "dated, including the late seal" },
        { kind: "repo", href: blob("data/kappa-inputs.csv"), label: "data/kappa-inputs.csv", note: `${bt.kappa.n} rows, every input behind κ` },
      ],
    },
  ];

  return (
    <div className="jg">
      <section className="jg-hero" aria-labelledby="jg-h">
        <div className="jg-hero-copy">
          <p className="eyebrow">For judges · Long Tail × CoinGecko · Analytics, Data &amp; Media</p>
          <h1 id="jg-h" className="jg-h1">Don’t trust the desk. <em>Check it in three clicks.</em></h1>
          <p className="jg-lede">Every claim on Weekend Desk points at something you can open yourself: a page of the live app, a file in the public repo, or a transaction on the Solana explorer. Every number on this page is read from a file in the repo when the page is built.</p>
          <div className="jg-cta">
            <Link className="btn" href="/pitch">The pitch deck · 11 sheets</Link>
            <a className="btn btn-ghost" href={REPO} target="_blank" rel="noopener">Source on GitHub ↗</a>
            <Link className="btn btn-ghost" href="/">The live desk</Link>
          </div>
        </div>
        <SealCard f={f} />
      </section>

      <section className="sheet jg-band jg-band-blue" aria-labelledby="jg-path-h" id="path">
        <div className="sheet-h"><h2 id="jg-path-h">The 60-second path</h2><span className="note">three clicks, three independent witnesses</span></div>
        <Reveal as="ol" className="jg-path">
          <li style={{ ["--j" as string]: 0 }}>
            <span className="jg-click">Click 1 · the stamp</span>
            <h3>Open the call</h3>
            <p>{s ? <>The front page shows <b>SEALED {s.callSha256.slice(0, 8)}</b>: sealed {utcHm(s.blockTimeUtc)} UTC on {utcDay(s.blockTimeUtc)}, {f.toBellMin !== null ? hMin(f.toBellMin) : "—"} before the {utcHm(f.times.open)} UTC bell, {mc && mc.noCall === mc.total ? `NO CALL on all ${mc.total} tickers` : "with its calls"}.</> : <>The front page shows the seal status for {f.blockId}.</>}</p>
            <Link className="btn" href="/">Open the call →</Link>
          </li>
          <li style={{ ["--j" as string]: 1 }}>
            <span className="jg-click">Click 2 · the hash</span>
            <h3>Verify in your browser</h3>
            <p>The Verify panel fetches the transaction and the published call JSON, recomputes sha256 with <code>crypto.subtle</code>, and prints MATCH or MISMATCH for each check: hash, memo body, signer, block time before the bell.</p>
            <Link className="btn" href="/#verify">Run Verify →</Link>
          </li>
          <li style={{ ["--j" as string]: 2 }}>
            <span className="jg-click">Click 3 · the chain</span>
            <h3>Read the memo on Solana</h3>
            <p>{s ? <>The explorer shows a Memo instruction reading <code>{s.memo.slice(0, 26)}…sha256:{s.callSha256.slice(0, 8)}…</code>, fee payer <span className="data">{short(s.signer)}</span>, block time {s.blockTimeUtc.slice(11, 19)} UTC.</> : <>The desk’s devnet receipts are on the explorer.</>}</p>
            {s && <a className="btn" href={s.explorer} target="_blank" rel="noopener">Open the transaction ↗</a>}
          </li>
        </Reveal>
      </section>

      <section className="sheet" aria-labelledby="jg-crit-h" id="criteria">
        <div className="sheet-h"><h2 id="jg-crit-h">What you are judging, and where to look</h2><span className="note">criteria quoted from the <a href={LISTING} target="_blank" rel="noopener">Long Tail listing ↗</a></span></div>
        <div className="jg-receipts" aria-label="Receipts">
          <div><CountUp className="jg-num" value={run3} text={run3.toLocaleString("en-US")} /><span>CoinGecko requests in fetch run 3, {f.cg.run3.http429} × 429</span></div>
          <div><CountUp className="jg-num" value={f.candles} text={f.candles.toLocaleString("en-US")} /><span>hourly candles from {f.pools} pools</span></div>
          <div><CountUp className="jg-num" value={v.summary?.passed ?? 0} text={`${v.summary?.passed ?? "—"}/${(v.summary?.passed ?? 0) + (v.summary?.failed ?? 0)}`} /><span>offline verifier checks passed</span></div>
          <div><CountUp className="jg-num" value={f.last.volUsd / 1e6} decimals={1} text={usdM(f.last.volUsd)} /><span>xStock volume while the NYSE was shut, {f.last.id}</span></div>
        </div>
        <div className="jg-crit">
          {criteria.map((c) => (
            <article className="jg-c" key={c.id} id={c.id} aria-labelledby={`${c.id}-h`}>
              <header className="jg-c-h">
                <h3 id={`${c.id}-h`}>{c.name}</h3>
                <blockquote>“{c.quote}”</blockquote>
              </header>
              <div className="jg-c-b">
                <p className="jg-c-claim">{c.claim}</p>
                {c.fig}
                <Evidence items={c.ev} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="sheet" aria-labelledby="jg-ver-h" id="verify-yourself">
        <div className="sheet-h"><h2 id="jg-ver-h">Verify it yourself</h2><span className="note">no wallet, no API key</span></div>
        {s && f.callFileSha && (
          <Reveal as="figure" className="jg-wit" aria-label="Two witnesses, one hash: the site's call JSON and the memo on Solana">
            <div className="jg-w">
              <span className="jg-w-k">The site serves</span>
              <a className="data" href={`${SITE}${f.rawCallPath}`} target="_blank" rel="noopener">{f.rawCallPath}</a>
              <span className="jg-w-n">the call, every input, byte for byte</span>
            </div>
            <svg className="jg-arrow" viewBox="0 0 120 44" aria-hidden="true"><path d="M2 22H112M102 12l10 10-10 10" /><text x="57" y="10" textAnchor="middle">sha256</text></svg>
            <div className={`jg-w jg-w-hash ${f.callFileSha === s.callSha256 ? "is-match" : "is-miss"}`}>
              <span className="stamp">{f.callFileSha === s.callSha256 ? "MATCH" : "MISMATCH"}</span>
              <b className="data">{s.callSha256.slice(0, 8)}</b>
              <span className="data jg-w-full">{s.callSha256}</span>
            </div>
            <svg className="jg-arrow jg-arrow-l" viewBox="0 0 120 44" aria-hidden="true"><path d="M118 22H8M18 12L8 22l10 10" /><text x="63" y="10" textAnchor="middle">memo field</text></svg>
            <div className="jg-w jg-w-chain">
              <span className="jg-w-k">Solana mainnet holds</span>
              <a className="data" href={s.explorer} target="_blank" rel="noopener">{short(s.signature, 6, 6)} ↗</a>
              <span className="jg-w-n">slot {s.slot}, signed by the desk, block time {utcHm(s.blockTimeUtc)} UTC, before the {utcHm(f.times.open)} UTC bell</span>
            </div>
          </Reveal>
        )}
        <div className="jg-steps">
          <div className="jg-step">
            <span className="jg-click">Step A · the seal hash</span>
            <p>The site serves the call JSON byte for byte. Its sha256 must equal the hash inside the memo on chain.</p>
            {s && f.callFileSha && <Terminal title="any terminal" lines={[
              { cmd: `curl -s ${SITE}${f.rawCallPath} | shasum -a 256` },
              { out: `${f.callFileSha}  -`, tone: "hash" },
              { out: `# memo: …|sha256:${s.callSha256}`, tone: "dim" },
              { out: f.callFileSha === s.callSha256 ? "MATCH" : "MISMATCH", tone: f.callFileSha === s.callSha256 ? "pass" : "fail" },
            ]} />}
          </div>
          <div className="jg-step">
            <span className="jg-click">Step B · the memo on the explorer</span>
            <p>{s ? <>Open <a href={s.explorer} target="_blank" rel="noopener">the transaction ↗</a> and compare:</> : <>Compare on the explorer:</>}</p>
            {s && (
              <dl className="jg-compare">
                <div><dt>Memo</dt><dd><code className="jg-memo">{s.memo}</code></dd></div>
                <div><dt>Fee payer</dt><dd className="data">{s.signer} <span className="muted">(the desk, <a href={blob("desk.json")} target="_blank" rel="noopener">desk.json</a>)</span></dd></div>
                <div><dt>Block time</dt><dd className="data">{s.blockTimeUtc} <span className="muted">· bell {f.times.open.replace(".000Z", "Z")}</span></dd></div>
                <div><dt>Result</dt><dd>success, slot <span className="data">{s.slot}</span> <span className="muted">(our copy: <a href={blob(s.chainRecord)} target="_blank" rel="noopener">data/chain/…</a>, <code>meta.err</code> null)</span></dd></div>
              </dl>
            )}
          </div>
          <div className="jg-step jg-step-wide">
            <span className="jg-click">Step C · the offline verifier</span>
            <p>Re-derives the backtest from the committed fixture, re-checks every recorded memo, and re-runs the rule on the sealed inputs, with no network. The output below is the committed receipt (<a href={blob(VERIFY_RECEIPT)} target="_blank" rel="noopener">{VERIFY_RECEIPT}</a>), not a mock.</p>
            <Terminal title="clone, install, verify" lines={[
              { cmd: `git clone ${REPO} && cd weekender` },
              { cmd: "pnpm install --frozen-lockfile" },
              { cmd: "pnpm verify" },
              { out: "…", tone: "dim" },
              ...verifyLines.map((l) => ({ out: l, tone: "pass" as const })),
              ...pick(/^(PASS|FAIL) verify_offline:/).map((l) => ({ out: l, tone: (v.summary?.failed ? "fail" : "pass") as "pass" | "fail" })),
            ]} />
            <p className="jg-more">Also from the README: <code>pnpm test</code> (Vitest), <code>pnpm backtest</code> (rewrites <span className="data">data/backtest.json</span>{f.bench.reproduces ? <>; the {f.bench.at.slice(0, 10)} bench reproduced it byte for byte</> : null}), <code>pnpm dev</code> (the site on :3104). <a href={`${REPO}${f.anchors.matrix}`} target="_blank" rel="noopener">The run matrix ↗</a></p>
          </div>
        </div>
      </section>

      <section className="sheet jg-band jg-band-paper" aria-labelledby="jg-lim-h" id="limits">
        <div className="sheet-h"><h2 id="jg-lim-h">Honest limits</h2><span className="note">lifted verbatim from the README · <a href={`${REPO}${f.anchors.limits}`} target="_blank" rel="noopener">source ↗</a></span></div>
        <ol className="jg-limits">
          {f.limits.map((l, i) => <li key={i}><Md s={l} /></li>)}
        </ol>
        <p className="caption">{st === "scored" ? <>The live call was scored {f.score!.scoredAtUtc.replace("T", " ").replace(/:\d\dZ$/, "")} UTC; its result is on <Link href="/">/</Link> and in <a href={blob(`data/calls/${f.blockId}.score.json`)} target="_blank" rel="noopener">data/calls/{f.blockId}.score.json</a>.</> : <>The live call is not scored yet; scoring reads the outcome hour ({utcHm(f.times.O)} UTC) and publishes whatever it is.</>} Dated mistakes: <a href={`${REPO}${f.anchors.wrong}`} target="_blank" rel="noopener">What we got wrong ↗</a></p>
      </section>

      <section className="sheet" aria-labelledby="jg-faq-h" id="faq">
        <div className="sheet-h"><h2 id="jg-faq-h">Questions a judge would ask</h2></div>
        <div className="jg-faq">
          <details>
            <summary>Was the call really sealed before the bell?</summary>
            <p>{s ? <>Yes. Block time {s.blockTimeUtc.replace("T", " ").replace("Z", "")} UTC; the bell was {utcHm(f.times.open)} UTC the same day. The scorer refuses any seal at or after the bell (<a href={blob("lib/score.ts")} target="_blank" rel="noopener">lib/score.ts</a>). It landed {s.sealLagMin} minutes after the 22:00 UTC anchor, past the planned 60, so it is labelled <b>later information</b>, not the planned window.</> : <>No desk seal is committed for {f.blockId}.</>}</p>
          </details>
          <details>
            <summary>NO CALL on all six. Is the model broken?</summary>
            <p>No: that is the rule working. The model’s numbers this weekend were {models.length ? `${Math.min(...models).toFixed(1)}–${Math.max(...models).toFixed(1)} bps` : "small"}, every one inside its ticker’s price-noise floor{f.floorRange ? ` (${f.floorRange.lo.toFixed(1)}–${f.floorRange.hi.toFixed(1)} bps)` : ""}. In the backtest the rule says NO CALL on {pct1(bt.k6.abstainRate)} of ticker-weekends ({bt.k6.abstained} of {bt.k6.evaluatedRows}).</p>
          </details>
          <details>
            <summary>Does the forecast beat simple baselines?</summary>
            <p>No, and the page says so. Mean absolute error {bt.deployedPolicy.mae.deployed.toFixed(1)} bps against {bt.deployedPolicy.mae.b0.toFixed(1)} for “no move”, {bt.deployedPolicy.mae.b1.toFixed(1)} for “back to Friday” and {bt.deployedPolicy.mae.b2.toFixed(1)} for the unsplit move; no paired interval excludes 0. A switch frozen with the rule moved the headline to the split and the sealed record.</p>
          </details>
          <details>
            <summary>Do I need an API key or a wallet to check any of this?</summary>
            <p>No. The CoinGecko inputs are committed, so the site, the backtest and the verifier run without a key; a Pro key is needed only to re-fetch. Reading the chain needs no wallet. A wallet is only for sealing your own call on <Link href="/seal">/seal</Link>.</p>
          </details>
          <details>
            <summary>Is “SOL-explained” a cause?</summary>
            <p>No. It is a regression share: the ticker’s trailing beta to SOL in the hours the NYSE is shut, times SOL’s move. The README lists it among the limits.</p>
          </details>
          <details>
            <summary>Who signed the mainnet transaction?</summary>
            <p>{s ? <>The desk key <span className="data">{short(s.signer)}</span>, run by a human with <a href={blob("scripts/seal.ts")} target="_blank" rel="noopener">scripts/seal.ts</a> and <code>--confirm-mainnet</code>. The seal script fetched the inputs twice, {f.fetchGap ? `${f.fetchGap.min} min ${f.fetchGap.sec} s` : ""} apart, and the second fetch changed {s.fetches[1]?.changed ?? "—"} rows before it signed.</> : null}</p>
          </details>
        </div>
      </section>
    </div>
  );
}
