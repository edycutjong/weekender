# K5 — NYSE holiday and early-close list (2025-06 → 2026-12)

`lib/calendar.ts` must match NYSE's own sources 100% (`tests/calendar.test.ts`).

| Source | What it covers | Read |
|---|---|---|
| https://www.nyse.com/markets/hours-calendars | 2026 holidays + early-close footnotes (the live page lists 2026–2028 only) | 2026-12-12 |
| https://www.nyse.com/publicdocs/ICE_NYSE_2025_Yearly_Trading_Calendar.pdf (sha256 `3e8b540a…6a34226e`) | 2025, Jun–Dec rows read from the colour-coded calendar ("Exchange Holiday – Market Closed", "Early Market Close at 1pm eastern"); the PDF states dates are "correct as of Dec. 12, 2024 but are subject to change" | 2026-12-12 |

**Full closures:** 2025-06-19, 2025-07-04, 2025-09-01, 2025-11-27, 2025-12-25, 2026-01-01, 2026-01-19, 2026-02-16, 2026-04-03, 2026-05-25,
2026-06-19, 2026-07-03 (Independence Day observed), 2026-09-07, 2026-11-26, 2026-12-25.
**Early closes (13:00 ET):** 2025-07-03, 2025-11-28, 2025-12-24, 2026-11-27, 2026-12-24.
**Special closures:** none listed for 2026 on the live page. 2025: none shown for Jun–Dec in the PDF.

## Splits / share-count actions of the underlyings, 2025-06-01 → 2026-12-12
| Underlying | Result | Source |
|---|---|---|
| NVDA | none found in window (last: 10:1 on 2024-06-10) | companiesmarketcap.com/nvidia/stock-splits/ |
| TSLA | none found in window (last: 3:1 on 2022-08-25) | companiesmarketcap.com/tesla/stock-splits/ |
| AAPL | none found in window (last: 4:1 on 2020-08-31) | companiesmarketcap.com/apple/stock-splits/ |
| MSTR | none found in window (last: 10:1 on 2024-08-08) | companiesmarketcap.com/microstrategy/stock-splits/ |
| SPY, QQQ, CRCL | not verified (sources returned no data) | — |

The pages' copyright footer reads 2025, so a split late in 2026 might be missing from them. The data-driven level-shift gate is the backstop:
every level shift it fires is listed in `docs/receipts/killtest.md` and checked against this table.
