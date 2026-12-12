# Web (W1) — live checks, 2026-12-12

Live URL: https://weekend-desk.vercel.app (Vercel, Next.js 15.5, deployed from this repo; `SOLANA_RPC_URL` and `COINGECKO_API_KEY` are server-side env vars).

| Check | Result |
|---|---|
| Routes on the live URL | `/`, `/weekends`, `/method`, `/ledger`, `/api/og/latest`, `/api/health`, `/api/call/latest`, `/api/replay/2026-W47?ticker=NVDAx`, `/api/ledger`, `/api/verify?sig=…&cluster=devnet`, `/raw/{RULE.md,backtest.json,kappa-inputs.csv}` → 200; unknown path → 404 |
| Page load (Playwright, `load` event, from Jakarta) | `/` 0.23 s · `/weekends?w=2026-W47` 0.99 s (after the QA-round-3 deploy, one run each); curl total `/` 0.34 s, `/api/og/latest` 2.5 s (render) |
| `/api/health` | RPC `keyed (server env)`, chain read ok, CoinGecko `GET /key` status ok |
| Byte-exact published files | `/raw/RULE.md` sha256 7c8c05db6e059ee1… = rule hash; `/raw/backtest.json` sha256 5f14d414f60ac938… = the wd1rec memo |
| In-browser Verify (live, Chromium) | rule freeze MATCH · backtest record MATCH · W49 rehearsal MATCH with timing "landed AFTER the bell" (labelled late rehearsal) |
| Key in the client bundle | `grep -rlF` over `.next/static` for the variable names, the header name, the key value and the RPC key: 0 files each; the live site's JS chunks (494 KB) fetched and grepped for the key value and RPC key: 0 hits |
| 375/390 px | `documentElement.scrollWidth` = 375 on `/`, `/weekends`, `/method`, `/ledger` |
| Hover/focus feedback | byte-diff screenshot before/after hover on 17 element classes: 17 PASS |
| Tests | `pnpm test` 137 passed (15 files), `tsc` clean |

| Percentages | every % on the site and the share card is `exp(bps/10⁴) − 1` of log-return bps (RULE.md: `S = 10⁴ × ln(P(O)/P(A))`), e.g. +652 → +6.7 %, +2,286 → +25.7 % |
