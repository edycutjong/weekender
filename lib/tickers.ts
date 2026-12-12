// The six tickers (+ MSTRx spare). Mints read from CoinGecko /rwas/{id}?tokens=true (probe 2026-12-09) and re-read by scripts/spike.ts.
export type Ticker = "SPYx" | "QQQx" | "NVDAx" | "TSLAx" | "AAPLx" | "CRCLx" | "MSTRx";

export interface TickerInfo { ticker: Ticker; rwaId: string; mint: string; spare?: boolean }

export const TICKERS: TickerInfo[] = [
  { ticker: "SPYx", rwaId: "spdr-s-p-500-etf-trust", mint: "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W" },
  { ticker: "QQQx", rwaId: "invesco-qqq-etf", mint: "Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ" },
  { ticker: "NVDAx", rwaId: "nvidia", mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh" },
  { ticker: "TSLAx", rwaId: "tesla", mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB" },
  { ticker: "AAPLx", rwaId: "apple", mint: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp" },
  { ticker: "CRCLx", rwaId: "circle-internet-group", mint: "XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1" },
  { ticker: "MSTRx", rwaId: "microstrategy", mint: "XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ", spare: true },
];

export const WSOL = "So11111111111111111111111111111111111111112";
