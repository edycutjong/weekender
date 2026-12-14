<div align="center">
  <img src="docs/assets/icon-animated.svg" alt="Weekend Desk icon" width="144">
  <h1>Weekend Desk</h1>
  <p><em>The NYSE is closed, the tokens aren't. A call for Monday's open, made from weekend xStock trading, to be sealed on Solana before the bell and scored after it.</em></p>
  <img src="docs/assets/readme-hero-animated.svg" alt="Weekend Desk: the chart roll for 2026-W47 NVDAx, replayed by the frozen rule v1, not on chain. A steel-blue pen draws the weekend while the NYSE is shut, the call is fixed at Sunday's 22:00 UTC anchor, and after Monday's bell the pen runs vermilion to the open, stamped WRONG WAY · OUT OF BAND." width="100%">

  <p><strong>Status 2026-12-14:</strong> the frozen rule, the backtest record and a full seal-to-score rehearsal are on Solana <strong>devnet</strong>. The live 2026-W50 call is <strong>sealed on mainnet</strong> (Mon 14 Dec 00:56:47Z, before the NYSE open, cohort <em>later-information</em>) and <strong>every one of its six tickers is NO CALL</strong>: the rule refused small edges, so there is no direction to score. It was <strong>scored after the bell</strong> (Mon 14 Dec 16:00Z, outcome hour 15:00Z, no substitution): six NO CALLs leave no direction to hit or miss, so the record is <strong>0 calls, 0 hits, 0 misses</strong>; the realized weekend-to-outcome moves are printed in <code>data/calls/2026-W50.score.json</code>. Every number below is printed by a script or log in this repo, or is marked as a manual check.</p>

  <br/>

  [![Live Demo](https://img.shields.io/badge/🚀_Live-Demo-06b6d4?style=for-the-badge)](https://weekender.edycu.dev)
  [![Demo Video](https://img.shields.io/badge/▶_Demo-Video_(3_min)-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/Vjt2CrfEWnM)
  [![Pitch deck](https://img.shields.io/badge/Pitch_deck-11_sheets-1F5F8B?style=for-the-badge)](https://weekender.edycu.dev/pitch)
  [![Judge's guide](https://img.shields.io/badge/Judge's_guide-60--second_check-14201F?style=for-the-badge)](https://weekender.edycu.dev/judge)
  [![X Post](https://img.shields.io/badge/𝕏_Launch-Post-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/edycutjong/status/2132428099434524715)
  [![dev.to](https://img.shields.io/badge/DEV-Write--up-0A0A0A?style=for-the-badge&logo=devdotto&logoColor=white)](https://dev.to/edycutjong/my-pre-registered-rule-for-mondays-open-cant-beat-no-move-i-sealed-this-weeks-call-on-solana-1efg)
  [![Built for Long Tail](https://img.shields.io/badge/Superteam_Earn-Long_Tail_×_CoinGecko-8b5cf6?style=for-the-badge)](https://superteam.fun/earn/hackathon/long-tail/)
  [![Track](https://img.shields.io/badge/🏁_Track-Analytics%2C_Data_%26_Media-b45309?style=for-the-badge)](https://superteam.fun/earn/hackathon/long-tail/)

  <br/>

  ![Next.js](https://img.shields.io/badge/Next.js_15-black?style=flat&logo=next.js)
  ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
  ![Solana](https://img.shields.io/badge/Solana-Memo_program-14F195?style=flat&logo=solana&logoColor=black)
  ![CoinGecko](https://img.shields.io/badge/Data_by-CoinGecko_API-8DC63F?style=flat)
  ![Tests](https://img.shields.io/badge/tests-177_passing-2ea44f?style=flat)
  [![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)
  [![CI](https://github.com/edycutjong/weekender/actions/workflows/ci.yml/badge.svg)](https://github.com/edycutjong/weekender/actions/workflows/ci.yml)
  [![Release](https://img.shields.io/github/v/release/edycutjong/weekender?sort=semver)](https://github.com/edycutjong/weekender/releases/latest)

</div>

---

## 📸 See it in Action

<p align="center">
  <a href="https://weekender.edycu.dev/weekends?w=2026-W47"><img src="docs/broll.gif" alt="The live /weekends page replaying 2026-W47 at its own replay speed (the weekend from Friday's close to two hours after the outcome hour in 2.6 seconds): two of the six pens (SPYx, QQQx) draw the weekend in steel blue while the NYSE is shut, pass the anchor where the call is fixed, and turn vermilion for the hour of Monday's bell; each lane then shows its call, its band and the open 30 minutes after the bell, both stamped WRONG WAY · OUT OF BAND." width="100%"></a>
</p>

A real capture of the live site, played at the page's own replay speed (the weekend from Friday's close to two hours after the outcome hour, in 2.6 s, eased, with post-bell hours drawn 4× wider): [`/weekends?w=2026-W47`](https://weekender.edycu.dev/weekends?w=2026-W47), two of its six lanes (SPYx, QQQx). That weekend is the one the page's own "Largest model error" chip points to, picked by the rule, not by hand. It is a replay by the frozen rule v1 (not sealed at the time), and every call on it went the wrong way.

<p align="center">
  <img src="docs/screenshots/call-pending.png" alt="The front page on 2026-12-12: the call for Monday 14 Dec, stamped NOT YET SEALED with the countdown to the Sunday 22:00 UTC anchor and the NYSE bell; below it the NVDAx weekend split (+652 bps, of which +102 SOL and +550 the rest) and the in-sample return rate κ = 0.06 with its 95% interval [−0.67, 1.13]." width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/verify-live.png" alt="The Receipts page re-checking three devnet transactions in the visitor's browser: the frozen rule, the recorded backtest and the replayed 2026-W49 call, each with landed slot and time, signer, memo decoded from the instruction bytes and a sha256 that matches." width="70%">
</p>

The second screenshot is the product's own `/ledger` verifier: it recomputes each sha256 in your browser and reads the transaction from a Solana RPC, so you do not have to trust this README. Data by [CoinGecko API](https://www.coingecko.com/en/api).

## 💡 The Problem & Solution

### The Problem
Tokenized stocks on Solana (xStocks) trade all weekend while the NYSE is shut. A weekend move in TSLAx or NVDAx mixes news about the company with plain crypto beta, because only crypto-native traders are awake. People read the weekend number as news, and we found no published measure of how much of it survives Monday's open ("we found none", not "none exists").

### The Solution
Weekend Desk keeps a record instead of an opinion. A rule frozen in [`RULE.md`](RULE.md) before the rule was ever run on real data splits each weekend move into the part explained by SOL while the NYSE was dark and the rest, then calls the move from Sunday 22:00 UTC to 30 minutes after Monday's bell, with an 80% band, or says **NO CALL** when its model is smaller than the noise in the data. The call and the sha256 of its canonical JSON go into one Solana Memo transaction before the bell; after the open the page reads that memo back and scores it against three naive baselines. Anyone can recompute the hash in a browser. Backtested weekends are always labelled "replayed by the frozen rule, not sealed at the time".

What the data said (`pnpm backtest`, 49 evaluated weekends × 6 tickers = 294 rows, 2026-W01 → 2026-W49, printed whatever it was): the return rate κ = 0.057 with 95% interval [−0.67, 1.13], so the data **cannot tell κ from 0**; the deployed rule's mean absolute error is 166.6 bps against 164.3 for "no move", 176.0 for "back to Friday" and 164.6 for the unsplit weekend move, so it does not beat "no move" or the unsplit move, and its 9.4 bps lower error than "back to Friday" (95% CI [−22.6, 3.4]) is not distinguishable from 0; and it abstains on 83.3% of ticker-weekends. The headline therefore leads with the decomposition and the sealed record, not the forecast (the switch conditions were fixed before the first fetch and are printed in `data/backtest.json` under `headline.rule`: switch when the deployed MAE beats neither "no move" nor the unsplit move with a paired interval excluding 0, or the abstain rate exceeds 70%, or the live call abstains on a majority of tickers).

## 🏗️ Architecture & Tech Stack

<p align="center">
  <a href="docs/architecture.png"><img src="docs/architecture.png" alt="Weekend Desk architecture, as built: sealed before the bell, scored by reading it back. A to-scale band of real CoinGecko hourly closes for six xStocks (weekend 2026-W49, rebased to zero at Sunday's 22:00 UTC anchor close) shows what the rule may read and what traded after it, in hindsight; below it, the call and its hash must land in one Solana memo before Monday's 09:30 New York bell (the 2026-W50 mainnet memo is drawn as not yet sealed), and the scorer reads the call back from that memo." width="100%"></a>
</p>

Drawn from the code at commit `9a18fab`. Source: [`docs/architecture.html`](docs/architecture.html) (open it in a browser). The price lines in the CoinGecko band are real: hourly closes from the committed backtest fixture (`data/fixtures/backtest/inputs.json.gz`, 2026-W49), each rebased to zero at its own anchor close, with time to scale. They are single-pool closes (the largest pool per ticker), not the rule's volume-weighted price, and the vertical scale is shared and unlabelled. Every mono label names a file, function or literal that exists in this repo, and [`tests/architecture.test.ts`](tests/architecture.test.ts) checks each one (existence, not meaning), so a rename breaks the test instead of silently leaving the diagram wrong. The diagram was drawn before the mainnet seal, so its 2026-W50 ticket shows only the fields fixed in advance and leaves the call and hash blank; the sealed memo is in Receipts below.

Full flow in Mermaid: [`ARCHITECTURE.md`](ARCHITECTURE.md).

| Layer | Choice |
|---|---|
| Language / tests | TypeScript (Node ≥ 22), pnpm, Vitest (177 tests in 20 files) |
| Web | Next.js 15 App Router, hand-written CSS, Big Shoulders + IBM Plex; deployed on Vercel at [weekender.edycu.dev](https://weekender.edycu.dev) |
| Data | CoinGecko Pro API (server-side only) |
| Chain | Solana Memo program, `@solana/web3.js`, Wallet Standard for "Seal mine" |
| State | none: files in git (`data/`), the chain is the ledger; no database, no AI in the product |

## 🏆 CoinGecko Integration: How CoinGecko API is used

CoinGecko is the engine: the weekend series does not exist anywhere else in usable form. The key is a Pro key read server-side (`x-cg-pro-api-key`, base `https://pro-api.coingecko.com/api/v3`); it appears in no client bundle (checked: 0 hits in the live JS chunks and `.next/static`).

| Endpoint | Used for | Where |
|---|---|---|
| `/rwas/{id}?tokens=true` | issuer → Solana mint list for each xStock | [`scripts/fetch.ts:136`](scripts/fetch.ts), [`scripts/spike.ts:32`](scripts/spike.ts) |
| `/onchain/networks/solana/tokens/{mint}/pools` | every USDC/USDT/SOL-quoted pool per token, paged up to 100 pages (2,000 pools; 5 of 6 tickers hit that cap, dead pools sort last) | [`scripts/fetch.ts:41`](scripts/fetch.ts); the HTTP client is [`lib/cg.ts`](lib/cg.ts) |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | the price series: hourly candles per pool, paged by time (`before_timestamp`) back to June 2025, stitched into one series per ticker | fetched in [`scripts/fetch.ts:77`](scripts/fetch.ts), stitched in [`lib/stitch.ts`](lib/stitch.ts) |
| `/onchain/networks/solana/pools/{pool}/trades` | measured that a candle's label is its START (an in-progress candle's close matched the latest trade: one candle, one pool) | [`scripts/spike.ts:84`](scripts/spike.ts), [`docs/receipts/spike.json`](docs/receipts/spike.json) |
| `/coins/solana/market_chart/range` | hourly SOL, the "crypto beta" leg of the decomposition | [`scripts/fetch.ts:98`](scripts/fetch.ts) (called with `solana` at :116), [`lib/rawstore.ts:68`](lib/rawstore.ts) |
| `/coins/{id}/market_chart/range` | CoinGecko's own xStock coin series as an independent check on the pool stitching (median deviation 12–22 bps, p90 33–67) | [`scripts/fetch.ts:98`](scripts/fetch.ts) and `:139`; result in [`docs/receipts/killtest.md`](docs/receipts/killtest.md) |
| `/onchain/wallets/{address}/balances` | `/me`: a wallet's xStock holdings × the call's band, shown as dollars only when the call has a band | [`app/api/me/route.ts:35`](app/api/me/route.ts) |

The spike hit 9 distinct endpoints (three more than the table: `/key`, `/tokens/{token}/ohlcv`, `/rwas/{id}/market_chart`), 33/33 OK ([`docs/receipts/spike.json`](docs/receipts/spike.json)); run 3 was 1,347 requests (1,011 for the six tickers the backtest uses + 336 for the spare MSTRx), all HTTP 200, 0 × 429 ([`logs/fetch-run3a.log`](logs/fetch-run3a.log), [`logs/fetch-run3b.log`](logs/fetch-run3b.log); two earlier runs are in [`logs/README.md`](logs/README.md)). The key's rate limit is 500 requests per minute. Data by CoinGecko API is printed on every page, share card and will be on every video frame that shows data (the video is not recorded yet).

### A worked row of `data/kappa-inputs.csv`
Row 1 of the 294: **2026-W01, SPYx, EST** (`pnpm backtest` writes the file; each column is defined in [`RULE.md`](RULE.md) §3–§4).

| Column | Value | Meaning |
|---|---|---|
| `pF` · `pA` · `pO` | 685.444 · 691.730 · 689.640 | stitched price at Friday's close F, Sunday 22:00 UTC anchor A, and the first clean hour after Monday's open O |
| `rBps` | 91.28 | weekend move, 10⁴·ln(pA/pF) |
| `rSolBps` · `beta` | 204.17 · 0.0381 | SOL's move over the same hours · SPYx's trailing "dark-hours" beta to SOL |
| `sBps` · `restBps` | 7.78 · 83.49 | the SOL-explained part (beta × SOL move) · the rest (91.28 − 7.78) |
| `S` | −30.25 | what happened from A to O: 10⁴·ln(pO/pA) |
| `model` · `floorBps` | −39.32 · 51.8 | the rule's raw forecast · the noise floor for SPYx |
| `status` · `deployed` | abstain · 0 | |model| is under the floor, so the deployed call is NO CALL |

## ⛓️ Live Deployment: How Solana is used

Solana is the notary, not decoration: a call only counts if its transaction landed **before the NYSE bell** and was signed by the desk. No wallet is needed to read anything; every page is a read-only call.

- **Memo program** (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`), formats in [`RULE.md`](RULE.md) §6: `wd1|<weekend>|<anchor>|<rule hash>|<TICKER:Ŝ:lo:hi or TICKER:NC,…>|sha256:<64 hex>` (the call itself: 163 bytes measured with all six NO CALL, 245 bytes with six test-value tickers (−999) on devnet, ≤ 260 worst case, [`tests/canonical.test.ts:58`](tests/canonical.test.ts)), `wd1rule|<sha256 of RULE.md>` (rule pre-registration), `wd1rec|<rule sha>|<backtest sha>` (record commitment), `wd1u|<weekend>|TICKER:up|down|flat,…` (a reader's own call).
- **Seal path** ([`scripts/seal.ts`](scripts/seal.ts)): fetches the inputs twice, ≥ 10 minutes apart, refuses to sign if any input row at or before the anchor changed, sends the memo, and recovers if the process dies after sending (localnet rehearsal 11/11 checks, including a kill-after-broadcast run that finalises the same signature, [`data/rehearsal/`](data/rehearsal/)).
- **Scoring** ([`scripts/score.ts`](scripts/score.ts), [`lib/score.ts`](lib/score.ts)): reads the memo back with `getTransaction`, takes the fee payer as the signer, and accepts only `blockTime` before the open. A seal after the anchor + 60 min is labelled "later information"; at or after the bell it is listed and never scored; an edited JSON whose hash does not match the memo withholds the score.
- **Seal mine** (`/seal`): a reader signs their own `wd1u` memo from any Wallet Standard wallet; the page shows the exact memo before signing. Outside wallets are counted from the chain, never from a claim: **0 outside wallets so far** (rows 2 and 6 of the table are test-only wallets generated and funded by the desk).

### Receipts

The six rows in the table are **devnet**. One mainnet Memo exists: the live 2026-W50 call, sealed by a human from desk `96PXSTamCUNhHbmjdvkW8fdKgzS7qEZ8RecQfQFaQjEz` ([`5FgHZJPkhz…ZsT3Bk7r`](https://explorer.solana.com/tx/5FgHZJPkhzPVBPDmHPuip51LZb3AKSxRYgK5VGeQWFLj4dncrRENggobWTsyPwkKKZ6W78MZv5ikT4i3ZsT3Bk7r), slot 481216893, 2026-12-14 00:56:47Z, 163 bytes, [`data/calls/2026-W50.seal.json`](data/calls/2026-W50.seal.json)). It landed 177 minutes after the 22:00Z anchor and before the NYSE open, so its cohort is **later-information** (sealed after the planned window, anchor + 60 min, but before the bell), not the planned window. **All six tickers are NO CALL** (`SPYx:NC,QQQx:NC,NVDAx:NC,TSLAx:NC,AAPLx:NC,CRCLx:NC`, inside the floors): this is the rule declining small edges, the same behaviour the backtest measured (it abstains on 83.3% of ticker-weekends, [`data/backtest.json`](data/backtest.json) `k6.abstainRate`), not a forecast and not a win. It was **scored after the bell** (2026-12-14 16:00Z, outcome hour 15:00Z): six NO CALLs, so 0 calls, 0 hits, 0 misses ([`data/calls/2026-W50.score.json`](data/calls/2026-W50.score.json)). The only other mainnet transaction is the desk's funding transfer (0.02 SOL, [`3WBZaMK6…ErFhJp6`](https://explorer.solana.com/tx/3WBZaMK6zMWSmcfkWDaszKuUo9XzSDWtwkr2kxJt6t8jB7iEJdJ1ERuEibBqsFnRYC7HRycbj4hq6QQrbErFhJp6), 2026-12-12 03:41:22Z, no memo; [`data/chain/ledger-mainnet.json`](data/chain/ledger-mainnet.json) lists both). Raw receipts: [`docs/receipts/`](docs/receipts/), [`data/chain/`](data/chain/).

| What | Signature | Slot | Block time (UTC) | Signer | Explorer |
|---|---|---|---|---|---|
| **MAINNET** 2026-W50 live call `wd1|2026-W50|…` (all six NC; cohort later-information; scored 2026-12-14 16:00Z: 0 calls) | `5FgHZJPkhz…T3Bk7r` | 481216893 | 2026-12-14 00:56:47Z | desk `96PX…QjEz` | [open](https://explorer.solana.com/tx/5FgHZJPkhzPVBPDmHPuip51LZb3AKSxRYgK5VGeQWFLj4dncrRENggobWTsyPwkKKZ6W78MZv5ikT4i3ZsT3Bk7r) |
| desk K4 memo-size test (test values −999, rule hash 00000000, not a call) | `3J5dXBdCRP…zgGLvp` | 532132086 | 2026-12-12 03:44:34Z | desk `Djh7…Q2gG` | [open](https://explorer.solana.com/tx/3J5dXBdCRPMhQ2dp4r4nYzrPPXbCmvgfV9ChB79gZF6CqgRpfXxJ7uTiZGHtfaKdqboqaBryCjCkRFhpkzzgGLvp?cluster=devnet) |
| tag transfer to the desk (K4, discovery check) | `5Z42YZW4iu…ejWxFX` | 532132095 | 2026-12-12 03:44:36Z | visitor `TAC2…qr2j` | [open](https://explorer.solana.com/tx/5Z42YZW4iuvBEsMBueVzkopWVbXmB4cG734qgScKNryLnC4R33Hp9zTVbXsxEMtx7DDin7UqSDiHdPZP6aejWxFX?cluster=devnet) |
| rule pre-registration `wd1rule|7c8c05db…` | `45LnuLUF8E…NJ7D3B` | 532132136 | 2026-12-12 03:44:46Z | desk `Djh7…Q2gG` | [open](https://explorer.solana.com/tx/45LnuLUF8EofSoSzisQMXctAyq1BBgutwzvzB81rJvSmzTq1Knntmm4cKTHbYpqG8FBa7rP2LM4ZGi7WUENJ7D3B?cluster=devnet) |
| 2026-W49 replay seal `wd1|…` (rehearsal, late, never counted) | `3fHqWVtvMp…5sQWLs` | 532132164 | 2026-12-12 03:44:53Z | desk `Djh7…Q2gG` | [open](https://explorer.solana.com/tx/3fHqWVtvMpmui5dF3Fk9Q63BVGdWdYcv3apZquX7CuUFKywxZNBgPcMsakwpNdv2NYjq7XLG1AAJ3G8kLx5sQWLs?cluster=devnet) |
| backtest record `wd1rec|7c8c05db…|5f14d414…` | `32XqgJ9RJF…x2e8df` | 532138801 | 2026-12-12 04:11:26Z | desk `Djh7…Q2gG` | [open](https://explorer.solana.com/tx/32XqgJ9RJF2PAQNmqq2qT4RAWKNNsJgvyFnHieAXRJ1PaT8LrJCxnWycucRyAsMANNqXUDXqEkV3ovSDZKx2e8df?cluster=devnet) |
| reader seal `wd1u|2026-W50|…` from a test-only browser wallet (code path, not an outside user) | `3rg89Tkstp…WEkcBt` | 532159036 | 2026-12-12 05:32:21Z | throwaway `J2dq…TBMC` | [open](https://explorer.solana.com/tx/3rg89TkstpHCMmFLDjU4WYJjaaJc9TY5jkNaKpw1PC6N4ADKvZzTQqPfASMPNpwgn3fhdtxFqeMydtTK4KWEkcBt?cluster=devnet) |

`RULE.md` v1 (sha256 `7c8c05db6e059ee12a0d1c044f8e6e33a1d668681651add083a35a4e628c5602`) was first committed in `fda6d34`; GitHub's server-side push record is 2026-12-12 03:02:02Z, before the rule was first run on real data and before the memo above that timestamps it (the CoinGecko fetch, spike and count test that preceded the freeze, 02:33–02:49Z, computed counts and price noise only). `data/backtest.json` sha256 `5f14d414…`, fixture `4592007b…` (of the decompressed file).

## 📊 Engineering Rigor

| Check | Result | Reproduce |
|---|---|---|
| Unit + integration tests | 177 passed, 20 files | `pnpm test` ([`docs/receipts/tests-2026-12-14.txt`](docs/receipts/tests-2026-12-14.txt)) |
| Typecheck | clean (exit 0) | `pnpm typecheck` (same receipt) |
| Backtest from the committed fixture | byte-identical `data/backtest.json`, 25.2 s | `pnpm backtest` |
| Offline verify, no network | 28/28 checks | `pnpm verify` |
| Clone → first page, zero config | 25.1 s (no API key needed) | `pnpm bench` ([`docs/receipts/bench-2026-12-12.md`](docs/receipts/bench-2026-12-12.md)) |
| Live site | 13 URLs 200 and in-browser verify 3/3 MATCH at the time of the receipt (earlier commit); `/seal` and `/me` returned 200 on 2026-12-12 (manual check, not in that receipt) | [`docs/receipts/web-p1d.md`](docs/receipts/web-p1d.md) |
| Kill test (K1) | bar of forty evaluable weekends met for all 6 tickers: 49 each | [`docs/receipts/killtest.md`](docs/receipts/killtest.md) |

### Attacks defeated

| Control | Why it is load-bearing | Test |
|---|---|---|
| No future data in any β, fit or band (the abstain floors are the one exception: measured once on 2026-W38→W49 and applied to all weekends, RULE.md §8) | a rule that peeked would look skilful for free | [`tests/rule.test.ts:103`](tests/rule.test.ts), [`tests/backtest.test.ts:167`](tests/backtest.test.ts) |
| Edited call JSON is a MISMATCH | the memo's hash is the only thing that makes the call binding | [`tests/score.test.ts:41`](tests/score.test.ts) |
| Seal at the bell is late, never scored | a call made after the open is not a call | [`tests/score.test.ts:28`](tests/score.test.ts) |
| A call signed by another wallet is not the desk's; duplicates ignored | anyone can send a `wd1` memo | [`tests/score.test.ts:83`](tests/score.test.ts) |
| Malformed memos are classified, never scored | hostile input | [`tests/canonical.test.ts:62`](tests/canonical.test.ts) |
| Re-serialised call.json refused on recovery | bytes are hashed, not values | [`tests/recovery.test.ts:36`](tests/recovery.test.ts) |
| Rule file frozen with its measured floors | tuning after the fact is visible | [`tests/invariants.test.ts:15`](tests/invariants.test.ts) |

### Honest limits (6)
1. The result is the hourly pool-aggregate price 30 minutes after the open, not the NYSE print; Sunday-night futures repricing is inside the window.
2. "Explained by SOL" is a regression share, not causation.
3. About 49 weekends per ticker is a small sample; the intervals are wide and κ's contains 0.
4. The reserve gate uses the reserve at fetch time (survivorship): pools that died are in no weekend.
5. Backtested weekends are replays by the frozen rule, not seals made at the time; only transactions that landed before an open carry SEALED. The one mainnet seal, 2026-W50, landed before the open but 177 minutes after the anchor, so it is in the later-information cohort, and its call is NO CALL on all six tickers; it was scored after the bell (outcome hour 15:00Z): nothing to hit or miss, and the abstentions are published with the outcomes (SPYx −37.2, QQQx +60.3, NVDAx −35.8, TSLAx +321.1, AAPLx −23.5, CRCLx −143.9 bps).
6. Thin pools can print large moves: NVDAx +2286 bps on the page's featured weekend is checked against CoinGecko's own `nvidia-xstock` coin (+2204 over the same hours), so it is an on-chain price move, not a NYSE one.

### What we got wrong
- **2026-12-12: we expected the rule to beat naive baselines. It does not.** Deployed MAE 166.6 bps vs 164.3 (no move), 176.0 (back to Friday), 164.6 (unsplit weekend move); no paired interval excludes 0. κ = 0.057 [−0.67, 1.13]. The rule was already frozen, so it was not tuned: we changed what the page leads with, as pre-stated.
- **2026-12-14: the live 2026-W50 call is NO CALL on all six tickers, and it was sealed late.** The plan was a seal at 22:15–22:45 UTC on Sunday 13 Dec; it landed at 00:56:47Z, 177 minutes after the anchor, so it is in the later-information cohort. The call itself is the rule declining small edges (all six inside their floors), which the backtest's 83.3% abstain rate predicted; there is no direction to be right or wrong about, only a record that the rule stayed silent. Scoring happens after Monday's open.
- **2026-12-12: the replay of 2026-W49 abstains everywhere.** It gives NO CALL on all six tickers (|model| ≤ 19.01 bps against floors of 30–84 bps), and 83.3% of the backtest's ticker-weekends abstain.
- **2026-12-12: the page could stop showing the sealed weekend on Monday before it was scored.** `upcomingBlock` rolled over to the next weekend too early; found in an automated review round, and fixed with tests in `00d4f8f` (the sealed weekend is held through Monday scoring).
- **2026-12-12: our first devnet transaction waited on a closed faucet.** The public devnet faucet was closed to the agent (commit `925bf0a`), so the K4 memo only landed once the desk had been funded by hand.

## 🚀 Getting Started

### Prerequisites
Node ≥ 22 and pnpm 10. No API key is needed to run the site, the backtest or the verifier: the inputs are committed. A CoinGecko Pro key is needed only to re-fetch data.

### Installation
```bash
git clone https://github.com/edycutjong/weekender.git && cd weekender
pnpm install --frozen-lockfile
cp .env.example .env          # only needed for fetching / sealing
pnpm dev                      # http://localhost:3104
```

`.env.example` (all four variables, no secrets):

```dotenv
PORT=3104
COINGECKO_API_KEY=            # Pro key, server-side only, header x-cg-pro-api-key
SOLANA_RPC_URL=https://api.devnet.solana.com   # use a keyed RPC for mainnet reads
DESK_KEYPAIR=~/.config/weekender/desk-devnet.json   # devnet only; never inside the repo
```

### Run matrix

| Goal | Command | Needs key / funds | Measured |
|---|---|---|---|
| See the product | `pnpm dev` | none | first page in 25 s from a clean clone |
| Re-derive every backtest number | `pnpm backtest` | none | 25.2 s, byte-identical |
| Check the claims offline | `pnpm verify` | none | 28/28, 24.3 s |
| Re-fetch from CoinGecko | `pnpm fetch` | `COINGECKO_API_KEY` | 1,347 requests in run 3 |
| Prove the sponsor calls | `pnpm spike` | `COINGECKO_API_KEY` | 9 endpoints, 33/33 OK |
| Rehearse seal → score on devnet | `pnpm rehearse:devnet` | funded devnet desk | PASS, 9/9 |
| Seal a live call on mainnet | `pnpm seal --block <id> --cluster mainnet --keypair <file> --confirm-mainnet` | human, funded mainnet desk | run by the human for 2026-W50 (2026-12-14 00:56:47Z) |

## 🧪 Testing & CI

```bash
pnpm lint
pnpm typecheck
pnpm test        # 177 tests
pnpm verify      # offline, no network
```

GitHub Actions (`.github/workflows/`):

| Workflow | What it does |
|---|---|
| `ci.yml` | lint, `tsc --noEmit`, unit tests, production build on every push and pull request |
| `codeql.yml` | CodeQL static analysis for JavaScript/TypeScript |
| `security.yml` | gitleaks over the full history, `pnpm audit` (high and above blocks), dependency review on pull requests |
| `e2e.yml` | smoke test of the live site (pages return 200 with their key text) and Lighthouse CI budgets (`lighthouserc.json`) |
| `release.yml` | [release-please](https://github.com/googleapis/release-please): Conventional Commits on `main` produce the next semantic version, `CHANGELOG.md` and the GitHub Release |
| `deploy.yml` | deploys to Vercel production only when a release is published (or run by hand), then smoke-tests the live site |

Dependabot keeps npm packages and Actions current. See [`CONTRIBUTING.md`](.github/CONTRIBUTING.md) for the commit convention.

## 📁 Project Structure

```
RULE.md            the frozen rule v1 (hash-pinned)
lib/               rule, stitch, score, canonical, chain, backtest, outside
scripts/           fetch, spike, backtest, verify, seal, score, rehearse, bench
app/               Next.js pages (/, /weekends, /method, /ledger, /seal, /me) + /api
data/              backtest.json, kappa-inputs.csv, fixtures/, chain/
docs/              architecture, receipts/, screenshots/, assets/
tests/             Vitest suites
```

## 📽️ Demo Materials

Live site: [weekender.edycu.dev](https://weekender.edycu.dev) · walkthrough and what to click: [`DEMO.md`](DEMO.md). The demo video is not recorded yet; a link will be added here when it is.

## 📄 License

[MIT](LICENSE)

## 🙏 Acknowledgments

Data by [CoinGecko API](https://www.coingecko.com/en/api). Built for Superteam Earn's Long Tail hackathon.
