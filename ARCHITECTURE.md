# Architecture

A Mermaid view of the flow as built. The to-scale drawing is [`docs/architecture.html`](docs/architecture.html); every code name below exists in this repo.
Data by CoinGecko API.

```mermaid
flowchart LR
  subgraph CG["CoinGecko Pro API"]
    P["/onchain/networks/solana/pools/{pool}/ohlcv/hour"]
    T["/onchain/networks/solana/tokens/{mint}/pools"]
    S["/coins/solana/market_chart/range"]
    W["/onchain/wallets/{address}/balances"]
  end
  subgraph Engine["Engine (lib/, scripts/)"]
    F["scripts/fetch.ts"] --> ST["lib/stitch.ts: one series per ticker, 2% outlier gate"]
    ST --> Q["lib/quality.ts: stale gate, level shifts, F/A/O availability"]
    Q --> R["lib/rule.ts: RULE.md v1, walk-forward"]
    R --> C["lib/canonical.ts: call JSON + sha256"]
  end
  subgraph Chain["Solana (Memo program)"]
    M["wd1 call memo, before the bell"]
    RM["wd1rule / wd1rec memos"]
  end
  subgraph Web["Next.js on Vercel"]
    L["/ledger: re-verify in the browser"]
    WK["/weekends: replays"]
    SM["/seal: reader's wd1u memo"]
    ME["/me: wallet x call band"]
  end
  T --> F
  P --> F
  S --> F
  C -->|"scripts/seal.ts (human-signed on mainnet)"| M
  RULE["RULE.md (sha256 pinned)"] --> R
  RULE -->|"scripts/rule_memo.ts"| RM
  M -->|"getTransaction"| SC["scripts/score.ts / lib/score.ts"]
  SC --> L
  RM --> L
  W --> ME
  SM --> M
  ST --> WK
```

## Timeline of one weekend

```mermaid
sequenceDiagram
  participant H as Human (signer)
  participant E as Engine
  participant CG as CoinGecko
  participant SOL as Solana
  participant W as Web
  Note over E,CG: Fri close F ... Sun 22:00 UTC anchor A
  E->>CG: hourly pool candles + SOL (rows up to A only)
  E->>E: fit on earlier weekends, call S-hat per ticker (or NO CALL)
  E->>E: fetch inputs twice, 10+ min apart, refuse if a row changed
  H->>SOL: sign wd1 memo (call + sha256), before Mon 14:30 UTC
  Note over SOL,W: NYSE bell, then first clean hour O
  E->>CG: outcome hour
  E->>SOL: getTransaction (signer, blockTime < bell)
  E->>W: score vs B0 / B1 / B2; SEALED becomes SCORED
```
