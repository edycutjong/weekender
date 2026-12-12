// X1 exposure: a wallet's xStock holdings × the desk's call band. Pure. bps are log-return bps (RULE.md S = 10⁴·ln); a dollar move is
// value × (exp(bps/1e4) − 1). The band is the call's own [lo, hi]; no band (NO CALL, or fewer than 20 residuals) means no dollar band, never a guess.
import { TICKERS } from "./tickers.ts";

export interface BalanceRow { address: string; symbol?: string; balance?: string; price_usd?: string | null; value_usd?: string | null }
export interface CallBand { ticker: string; nc: boolean; shat: number | null; lo: number | null; hi: number | null }
export interface Holding {
  ticker: string; mint: string; balance: number; priceUsd: number | null; valueUsd: number;
  call: "call" | "no-call" | "no-band"; midUsd: number | null; loUsd: number | null; hiUsd: number | null; shat: number | null; lo: number | null; hi: number | null;
}
export interface Exposure { holdings: Holding[]; totalValueUsd: number; bandedValueUsd: number; totalLoUsd: number | null; totalHiUsd: number | null; unbandedTickers: string[] }

const dollars = (value: number, bps: number) => value * (Math.exp(bps / 1e4) - 1);
const num = (x: string | null | undefined) => { const v = Number(x); return x != null && Number.isFinite(v) ? v : null; };

export function exposure(rows: BalanceRow[], call: CallBand[]): Exposure {
  const by = new Map(call.map((c) => [c.ticker, c]));
  const holdings: Holding[] = [];
  for (const t of TICKERS.filter((x) => !x.spare)) {
    const r = rows.find((x) => x.address === t.mint);
    if (!r) continue;
    const balance = num(r.balance) ?? 0, price = num(r.price_usd), valueUsd = num(r.value_usd) ?? (price !== null ? balance * price : 0);
    if (!(valueUsd > 0)) continue;
    const c = by.get(t.ticker);
    const hasCall = !!c && !c.nc && c.shat !== null;
    const hasBand = hasCall && c!.lo !== null && c!.hi !== null;
    holdings.push({
      ticker: t.ticker, mint: t.mint, balance, priceUsd: price, valueUsd,
      call: !hasCall ? "no-call" : hasBand ? "call" : "no-band",
      midUsd: hasCall ? dollars(valueUsd, c!.shat!) : null,
      loUsd: hasBand ? dollars(valueUsd, c!.lo!) : null, hiUsd: hasBand ? dollars(valueUsd, c!.hi!) : null,
      shat: c?.shat ?? null, lo: c?.lo ?? null, hi: c?.hi ?? null,
    });
  }
  const banded = holdings.filter((h) => h.loUsd !== null);
  return {
    holdings, totalValueUsd: holdings.reduce((a, h) => a + h.valueUsd, 0), bandedValueUsd: banded.reduce((a, h) => a + h.valueUsd, 0),
    // The total is the SUM of the per-holding bands: it assumes every ticker lands at the same edge together, a widest case. Said so on the page.
    totalLoUsd: banded.length ? banded.reduce((a, h) => a + h.loUsd!, 0) : null, totalHiUsd: banded.length ? banded.reduce((a, h) => a + h.hiUsd!, 0) : null,
    unbandedTickers: holdings.filter((h) => h.loUsd === null).map((h) => h.ticker),
  };
}

export const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
