# Kill test K1–K3 — 2026-12-12T02:49:20.064Z

Completed weekends 2025-W26 → 2026-W49 (76). Primary series = USDC/USDT-quoted pools. Counts only: no return, beta or kappa computed.

## K1 — evaluable weekends per ticker (bar: ≥ 40 for ≥ 5 tickers) → **PASS**

| Ticker | in range | usable | rows (β ok) | evaluable | first evaluable | O substituted | fresh F/A/O | F/A ≥2 pools | pools |
|---|---|---|---|---|---|---|---|---|---|
| SPYx | 73 | 73 | 61 | 49 | 2026-W01 | 0 | 1 | 0.877 | 5 |
| QQQx | 73 | 72 | 60 | 49 | 2026-W01 | 0 | 0.949 | 0.611 | 4 |
| NVDAx | 74 | 74 | 62 | 49 | 2026-W01 | 0 | 0.977 | 0.818 | 6 |
| TSLAx | 73 | 73 | 61 | 49 | 2026-W01 | 0 | 0.995 | 0.87 | 4 |
| AAPLx | 74 | 74 | 62 | 49 | 2026-W01 | 0 | 0.986 | 0.723 | 3 |
| CRCLx | 73 | 73 | 61 | 49 | 2026-W01 | 0 | 0.986 | 0.877 | 3 |

MSTRx swapped in: false. Passing: SPYx, QQQx, NVDAx, TSLAx, AAPLx, CRCLx.

## K2 — excluded share (bar: ≤ 15%) → **PASS**

| Ticker | excluded | reasons |
|---|---|---|
| SPYx | 0.0% | {} |
| QQQx | 1.4% | {"stale-A":1} |
| NVDAx | 0.0% | {} |
| TSLAx | 0.0% | {} |
| AAPLx | 0.0% | {} |
| CRCLx | 0.0% | {} |

## K3 — |ln(stitched / reference)| in bps at F / A / O (report-only)

| Ticker | vs xStock coin median F/A/O | p90 F/A/O | vs rwas aggregate (90 d, different instrument) median F/A/O | cross-pool dispersion median F/A/O | active pools F/A/O | floor_k provisional |
|---|---|---|---|---|---|---|
| SPYx | 16.2 / 17.2 / 17.2 | 38.5 / 63.2 / 42.9 | 42 / 33.1 / 56.4 | 17.8 / 14.1 / 20.9 | 2 / 2 / 3 | 46.2 |
| QQQx | 16.4 / 20.7 / 15.8 | 44.1 / 51.4 / 42.8 | 31.1 / 22.4 / 52.3 | 27.1 / 20.3 / 21.1 | 2 / 2 / 2 | 43.4 |
| NVDAx | 17.4 / 16.1 / 20.7 | 34.3 / 47.4 / 46.4 | 11.6 / 21.9 / 36.1 | 26 / 24.8 / 22.6 | 3 / 2 / 3 | 85.7 |
| TSLAx | 12.1 / 13.4 / 18.4 | 33.4 / 42.9 / 34.4 | 13.5 / 16.6 / 26.2 | 25.6 / 20 / 14.5 | 3 / 2 / 3 | 59.2 |
| AAPLx | 17.6 / 18.9 / 21.8 | 54.6 / 58.3 / 66.5 | 28.1 / 33.2 / 42.2 | 17.7 / 19.4 / 13.7 | 2 / 2 / 2 | 29.4 |
| CRCLx | 18.7 / 15 / 21.4 | 39.2 / 44.7 / 53.1 | 19 / 28.3 / 26.1 | 15.8 / 18 / 18.4 | 3 / 2 / 3 | 37.6 |

## Weekend volume share by quote asset (F → O hours, pools ≥ $20k reserve)

| Ticker | USDC | USDT | SOL |
|---|---|---|---|
| SPYx | 0.942 | 0 | 0.058 |
| QQQx | 0.794 | 0 | 0.206 |
| NVDAx | 0.794 | 0 | 0.206 |
| TSLAx | 0.873 | 0 | 0.127 |
| AAPLx | 1 | 0 | 0 |
| CRCLx | 0.925 | 0 | 0.075 |
| MSTRx | 0.638 | 0 | 0.362 |

## Level shifts fired by the gate (K5 cross-check against the split calendar)

- SPYx: none
- QQQx: none
- NVDAx: none
- TSLAx: none
- AAPLx: none
- CRCLx: none

## Diagnostics (labelled; not the headline; all seven tickers pooled)

| Ticker | no reserve gate: in range / evaluable / pools | SOL-quoted pools included: in range / evaluable / pools |
|---|---|---|
| SPYx | 73 / 49 / 12 | 73 / 49 / 7 |
| QQQx | 73 / 49 / 8 | 73 / 49 / 5 |
| NVDAx | 74 / 49 / 8 | 74 / 49 / 12 |
| TSLAx | 73 / 49 / 9 | 73 / 49 / 6 |
| AAPLx | 74 / 49 / 8 | 74 / 49 / 3 |
| CRCLx | 73 / 49 / 23 | 73 / 49 / 6 |
| MSTRx | 73 / 49 / 18 | 73 / 49 / 4 |
