# Demo guide

Live: https://weekend-desk.vercel.app (Data by CoinGecko API). No wallet is needed to read anything. The demo video is not recorded yet.

## 3-minute path
1. **/** — the call for the coming Monday. Until the human seals it on mainnet (Sun 13 Dec 22:15–22:45 UTC) the stamp reads NOT YET SEALED; after that it shows the transaction. The NVDAx split and κ cards are from the backtest (49 weekends × 6 tickers), with κ's interval [−0.67, 1.13].
2. **/weekends?w=2026-W47** — the replay: a pen draws the weekend while the NYSE is shut, then the Monday open. Every backtested weekend is labelled "replayed by the frozen rule, not sealed at the time".
3. **/method** — the frozen rule and its hash; `/raw/RULE.md` is the exact bytes that were hashed.
4. **/ledger** — click RE-VERIFY ALL: your browser recomputes each sha256 and reads the devnet transactions (rule, backtest record, W49 rehearsal). Paste your own RPC URL to avoid trusting ours.
5. **/seal?cluster=devnet** — free rehearsal of "Seal mine" with a devnet wallet; the exact memo is shown before you sign.
6. **/me** — paste a wallet address: its xStock balances (CoinGecko) turned into a dollar band from the call; with no band there are no dollars.

## From a clone (no API key)
```bash
pnpm install --frozen-lockfile && pnpm backtest && pnpm verify && pnpm dev   # http://localhost:3104
```
`pnpm backtest` reproduces `data/backtest.json` byte for byte; `pnpm verify` runs 28 offline checks.
