# RULE.md: Weekend Desk rule v1

**Status: FROZEN.** This file is the rule. Its sha256 (of these exact bytes) is the rule hash: it is written into every sealed call
(`wd1|…|<first 8 hex>|…`) and into `data/backtest.json`, and it is sealed on chain as a `wd1rule|<sha256>` memo; the git commit that first
contains this file, the push time and the memo signatures are recorded in `docs/receipts/rule-freeze.json`.
Every constant lives in the `## Constants` JSON block below; `lib/ruleConstants.ts` parses that block, so code, pages and this text
cannot drift apart. Any change, however small, is rule **v2** in a new file with a new hash. There is no tuning loop on evaluated weekends.

The rule's one implementation is `lib/rule.ts` (with `lib/stitch.ts`, `lib/quality.ts`, `lib/stats.ts`, `lib/calendar.ts`, `lib/canonical.ts`).
The backtest, the live call and the offline verifier all run it.

## 1. One clock

- Every price `P_k(t)` is the volume-weighted **close of the hourly candle ending at `t`** (the `[t − 1 h, t)` candle) across the ticker's
  eligible pools. A row "at `t`" therefore contains no trade at or after `t`. CoinGecko labels a candle by its **start** (measured on one
  pool, `docs/receipts/spike.json`); the stitcher converts every label to the candle end.
- `SOL(t)` = the last CoinGecko `/coins/solana/market_chart/range` point at or before `t`, at most `staleMaxMin` old.
- `F` = the NYSE close of the last session before the weekend (21:00 UTC in winter, 20:00 UTC in summer, 18:00 UTC on an early close),
  computed in `America/New_York` with the holiday and early-close lists in `lib/calendar.ts`.
- `A` = **Sunday 22:00 UTC**, fixed in UTC. The call uses rows ending at or before `A` only and is never re-anchored.
- `open` = 09:30 `America/New_York` of the next session. `O` = the first whole UTC hour at or after `open + 30 min`
  (15:00 UTC on Mon 14 Dec 2026; 14:00 UTC on EDT weekends).
- **Information cutoff.** The call for weekend `w` is computed only from a stitch truncated at `A_w`: a candle ending after `A_w` does not
  exist for any gate, including the transient gate's neighbour test and the level-shift medians.

## 2. Series and pool gates

- **Primary series** (the only series the call, the seal and the card use): pools whose non-xStock side is USDC or USDT
  (`pools.primaryQuotes`). A pool where the xStock is the quote side is admitted when its other side is USDC/USDT, read with `token=<mint>`.
  SOL-quoted pools feed only the labelled robustness series `series: "all"`.
- **Pool admission:** reserve ≥ `pools.minReserveUsd` (the reserve CoinGecko reports when the pool list is fetched: a survivorship
  choice, stated below); a pool's candles count from `pools.minHistoryHours` hours **after its first candle** (time, not a count of traded
  candles).
- **Per hour:** when ≥ `pools.outlierMinPools` pools print, a pool more than `pools.outlierPct`% from the hour's median close is dropped.
  A single-candle spike more than `pools.transientJumpPct`% from both neighbouring candles of the same pool, while those neighbours agree
  within that %, is dropped. Price = volume-weighted close of the remaining pools (equal-weighted if the hour's volume is 0).
- **Staleness:** an hour with no print carries the previous close with `staleLagMin` = minutes since the last printed candle's end. A
  price is usable only with `staleLagMin ≤ staleMaxMin`. Padded "empty interval" candles are never requested.
- **Price noise of an hour:** the cross-pool close spread in bps when ≥ 2 pools print, else that pool's `(high − low)/close` in bps.
- **Level shifts:** an hourly jump > `levelShift.jumpPct`% whose `levelShift.medianWindowHours`-hour medians either side differ by
  > `levelShift.medianPct`% (a split or re-denomination: it does not come back) breaks the series. Any window, call or outcome spanning it
  is excluded under its own reason.

## 3. Weekend decomposition

- `r_k(w) = ln(P_k(A)/P_k(F))`, `r_SOL(w) = ln(SOL(A)/SOL(F))`.
- **β_dark,k(w):** OLS slope through the origin of the ticker's on SOL's log returns over non-overlapping `windowHours`-hour windows that
  **end at the anchor** and start no earlier than the end of the last session's post-market (no US session of any kind inside; 7 windows
  on a normal weekend, more on a holiday weekend). A window counts when both ends of both series are priced within the stale gate and no
  level shift lies inside. Windows come from the trailing `betaDark.lookbackWeekends` weekends **strictly before `w`**; with fewer than
  `betaDark.minWindows` windows the lookback extends one weekend at a time to at most `betaDark.maxLookbackWeekends`. Still short:
  no call for that ticker-weekend (reason `beta-windows`).
- `s_k(w) = β_dark,k(w) × r_SOL(w)` (the SOL-explained part); `r_k − s_k` is the rest. Historical rows use their own β.

## 4. Snap, coefficients, call

- **Snap:** `S_k(w) = 10⁴ × ln(P_k(O)/P_k(A))` bps.
- **Fit set at weekend `w`:** every ticker-weekend `j` **strictly before `w`** (as seen in the stitch truncated at `A_w`) whose F/A gates
  pass, whose β exists and whose outcome is available. `σ_k` = sample standard deviation (n − 1) of `S` over that ticker's rows in the fit
  set; a ticker needs ≥ `fit.minOwnRows` rows and σ > 0 (else no call: `sigma-warmup`). The fit needs rows from ≥ `fit.minEarlierWeekends`
  distinct weekends (else no call: `fit-warmup`).
  *(Wording resolution, recorded at freeze: the spec's phrase "every evaluable weekend before `w`" is implemented as every such row before
  `w`; requiring earlier evaluable weekends would be circular, and the spec's own warm-up text has rows 13–25 feeding the fit.)*
- **Coefficients:** `(â, ĉ)` = weighted least squares through the origin of `S` on `10⁴·s` and `10⁴·(r − s)`, pooled over the fit set,
  weights `1/σ_k²`. Solved from the 2 × 2 normal equations; a singular system is no call (`fit-singular`).
- **Call:** `Ŝ_k(w) = â·10⁴·s_k(w) + ĉ·10⁴·(r_k(w) − s_k(w))` bps.
- **Band:** `[Ŝ + σ_k·q_lo, Ŝ + σ_k·q_hi]` where `q_lo`, `q_hi` are the `band.lo` and `band.hi` quantiles (type 7, linear interpolation)
  of the earlier **recursive** standardised residuals `(S(j) − Ŝ(j))/σ_k(j)`, pooled over tickers: each `Ŝ(j)` is the value the rule
  computed at `A_j` with the coefficients of that time (never today's coefficients applied backwards), before the abstain gate. Fewer than
  `band.minResiduals` residuals: the band is reported as not available (`x` in the memo); the call is still made. The band never
  silences a call.
- **Abstain (NO CALL):** when `|Ŝ| < floor_k`. `floor_k = max(floor.minBps, floor.noiseMultiple × median price noise)` over the F and A
  hours (never O) of the weekends in the trailing `floor.trailingDays` days before the freeze. Measured once by `scripts/freeze_rule.ts`,
  written into `floor.floorBps` below, and frozen with this file.
- **Baselines** (same rows, same walk-forward): `B0` no move (`Ŝ = 0`); `B1` back to Friday (`Ŝ = 10⁴·ln(P(F)/P(A))`); `B2` the unsplit
  weekend move `Ŝ = b̂₂·10⁴·r`, `b̂₂` = the one-regressor WLS through the origin on the same fit set and weights.

## 5. Outcome, scoring, cohorts

- **Outcome ladder (pre-registered):** the row ending at `O` is tried first, then `O + 1 h`, then `O + 2 h` (`outcome.ladderSteps`). A
  step counts only if (1) its stale lag ≤ `staleMaxMin`, (2) **the O gate** (HUMAN-TODO 20, frozen as proposed): its `staleLagMin` ≤ the
  minutes from the open to that hour, so the last printed candle ends after the bell, and (3) no level shift lies in `(A, that hour]`.
  The substitution is recorded. Nothing passes: "outcome unavailable", published as such, never scored from another source.
- **Scoring** reads `Ŝ`, `lo`, `hi` from the memo on chain (never re-derived). `hit` = sign(S) = sign(Ŝ) on non-abstained calls;
  `inBand` = lo ≤ S ≤ hi. Deployed-policy error `|S − Ŝ|` with an abstention counted as `Ŝ = 0`, beside B0/B1/B2 on the same rows.
- **Late** means only `blockTime ≥ open`; a late seal is listed, never scored. **One information cutoff for every seal, the desk's
  included:** `blockTime > A + laterInformationMin` minutes puts a seal in the labelled "later information" cohort; `sealLagMin` is printed.
- An outside wallet's `flat` is a hit when `|S| < floor_k`.

## 6. Seal protocol

- Desk call memo (Memo program `memo.program`, signer = desk):
  `wd1|<weekend id>|<anchor, minute precision>|<rule hash, 8 hex>|<TICKER:Ŝ:lo:hi or TICKER:NC, comma-separated, whole bps>|sha256:<64 hex>`.
  The call field **is** the sealed call. `sha256` is over the canonical call JSON (`lib/canonical.ts`: keys sorted, no whitespace, bps to
  1 decimal, prices and slopes to 8 significant digits), which also binds `inputsSha256`, the sha256 of the canonical input snapshot.
- Before sending, `scripts/seal.ts` fetches the inputs twice, ≥ 10 minutes apart, and refuses to sign if any input row ≤ `A` changed.
- Rule pre-registration memo: `wd1rule|<sha256 of RULE.md>`. Record commitment (backtest-only branch): `wd1rec|<rule sha256>|<backtest.json sha256>`.
- Outside seal: `wd1u|<weekend id>|TICKER:up|down|flat,…` plus a tag transfer to the desk (`tag.firstTryLamports`, else `tag.fallbackLamports`).

## 7. Pre-registered choices (frozen as proposed; the human did not edit them before the freeze)

- HUMAN-TODO 17: β_dark lookback extension to ≤ 20 weekends, else excluded (live: NO CALL); `floor_k` = 2 × the median price noise at F
  and A over the trailing 90 days; one "later information" cutoff (A + 60 min) for every seal, the desk's included.
- HUMAN-TODO 20: the O gate in §5.

## 8. Stated limitations

- The slope fitted on 6-hour dark-window returns is applied to the F→A return, which also contains Friday's post-market hours.
- The pool reserve gate uses the reserve at fetch time, not at each historical hour (survivorship); pools that died are out of every weekend.
- Hourly candles cannot show whether a trade inside the candle that contains the bell came before or after it; the O gate requires the
  last print's candle to end after the bell, which is the finest the data allows.
- `floor_k` comes from the most recent 90 days and is applied to every backtest weekend.
- The price is a stitched pool aggregate, not the NYSE print; the Sunday-night futures reopen is inside the snap.
- About 50 evaluable weekends per ticker is a small sample: intervals are wide.

## Constants

```json
{
  "version": 1,
  "tickers": ["SPYx", "QQQx", "NVDAx", "TSLAx", "AAPLx", "CRCLx"],
  "spareTicker": "MSTRx",
  "series": "primary",
  "anchorUtc": { "weekday": "Sunday", "hour": 22 },
  "staleMaxMin": 180,
  "windowHours": 6,
  "betaDark": { "lookbackWeekends": 13, "maxLookbackWeekends": 20, "minWindows": 80 },
  "betaOpen": { "windowHours": 6, "lookbackWeeks": 13, "minWindows": 50 },
  "fit": { "minEarlierWeekends": 13, "minOwnRows": 2 },
  "band": { "lo": 0.1, "hi": 0.9, "minResiduals": 20 },
  "floor": { "minBps": 20, "noiseMultiple": 2, "trailingDays": 90, "hours": "F,A", "measuredAt": "2026-12-12T03:00:00Z", "floorBps": { "SPYx": 51.8, "QQQx": 47.0, "NVDAx": 83.8, "TSLAx": 68.2, "AAPLx": 30.0, "CRCLx": 41.9, "MSTRx": 20.0 } },
  "outcome": { "openPlusMin": 30, "ladderSteps": 2, "oGate": "staleLagMin <= minutes from the open to the outcome hour" },
  "laterInformationMin": 60,
  "levelShift": { "jumpPct": 20, "medianPct": 15, "medianWindowHours": 24 },
  "pools": { "minHistoryHours": 336, "minReserveUsd": 20000, "primaryQuotes": ["USDC", "USDT"], "robustnessQuotes": ["USDC", "USDT", "SOL"], "outlierPct": 2, "outlierMinPools": 3, "transientJumpPct": 25 },
  "exclusionReportPct": 15,
  "tag": { "firstTryLamports": 0, "fallbackLamports": 1000 },
  "bootstrap": { "seed": 20261213, "resamples": 2000 },
  "memo": { "program": "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "callPrefix": "wd1", "rulePrefix": "wd1rule", "outsidePrefix": "wd1u", "recordPrefix": "wd1rec" }
}
```

## Floors measured at freeze

<!-- floors:start -->
Measured 2026-12-12T03:00:00Z over the F and A hours of 12 weekends (2026-W38 to 2026-W49), primary series,
stitched with the information cutoff at the measurement time. A carried (stale) hour has no noise reading and is skipped.

| Ticker | F/A hours priced | hours with a print | median noise (bps) | floor_k (bps) |
|---|---|---|---|---|
| SPYx | 24 | 24 | 25.9 | 51.8 |
| QQQx | 24 | 24 | 23.5 | 47.0 |
| NVDAx | 24 | 24 | 41.9 | 83.8 |
| TSLAx | 24 | 24 | 34.1 | 68.2 |
| AAPLx | 24 | 23 | 15.0 | 30.0 |
| CRCLx | 24 | 24 | 21.0 | 41.9 |
| MSTRx (spare) | 24 | 24 | 4.0 | 20.0 |
<!-- floors:end -->
