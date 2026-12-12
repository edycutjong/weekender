# seal.ts live-fetch test, 2026-12-12 03:11–03:15 UTC (P1b)

Command: `npx tsx scripts/seal.ts --block 2026-W49 --cluster devnet --dry-run --test-fetch --stability-wait-min 2`
(a past anchor, so `--test-fetch` skips the time gates; `--dry-run` never signs or writes call files)

- fetch #1 and fetch #2: 28 CoinGecko requests each (27 primary-candidate pools + SOL/USD range), 0 new candles, 0 changed candles
- stability check PASS: every input row ≤ the anchor identical across both fetches
- call recomputed after fetch #2: identical to the replay call (all six tickers abstain inside their floors; memo 163 bytes)
- wall time 3 min 27 s including the 2-minute wait (the live seal waits 10 minutes)
