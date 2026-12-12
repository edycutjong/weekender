# Fetch run log (K0a) — what each file is

| Run | Files | What happened |
|---|---|---|
| 1 | `fetch-run1.log`, `fetch-summary-run1-10pages.json` | 534 requests, 0 × 429. Pool lists capped at 10 pages; **OHLCV pager stopped on the first short page**. Superseded: the spike then showed page 11 is allowed, and a probe showed one OHLCV request covers at most ~56 days, so a short page is not the end of a pool's history (e.g. QQQx/USDC `FknDV1F5…`, created 2025-07-02, came back from 2026-10-16 only). |
| 2 | `fetch-run2-killed.log` | Lists paged to exhaustion (cap 100 pages); killed on purpose once the pager bug was found. |
| 3a | `fetch-run3a.log`, `fetch-summary-SPYx-QQQx-NVDAx-TSLAx-AAPLx-CRCLx.json` | Fixed pager (walks back by time to `pool_created_at`); reuses run 2's full pool lists. 1,011 requests, all HTTP 200, 0 × 429. |
| 3b | `fetch-run3b.log`, `fetch-summary-MSTRx.json` | MSTRx (spare): fresh full list + fixed pager. |

The kill test (`docs/receipts/killtest.md`) runs on run 3 data only. `data/raw/` is gitignored; `scripts/fetch.ts` re-creates it with your own key.
