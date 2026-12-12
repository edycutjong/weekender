// The two jump chips on /weekends, chosen by rule so nobody picks a flattering weekend by hand (specs/seed-data.md).
//   largestSol: argmax |s| (the SOL-explained part of the weekend move) over evaluated ticker-weekends
//   largestError: argmax |S − deployed| (the deployed call, abstain counted as 0 — the same policy as the backtest's MAE)
// Ties go to the earlier weekend, then to the ticker order of RULE.md.
export interface FeaturedRow { block: string; i: number; ticker: string; sBps: number; S: number; deployed: number }
export interface Featured { block: string; ticker: string; value: number }

function argmax(rows: FeaturedRow[], f: (r: FeaturedRow) => number, order: string[]): Featured | null {
  let best: FeaturedRow | null = null, bv = -Infinity;
  for (const r of rows) {
    const v = Math.abs(f(r));
    if (v > bv || (v === bv && best && (r.i < best.i || (r.i === best.i && order.indexOf(r.ticker) < order.indexOf(best.ticker))))) { best = r; bv = v; }
  }
  return best ? { block: best.block, ticker: best.ticker, value: f(best) } : null;
}

export function featured(rows: FeaturedRow[], tickerOrder: string[]) {
  return {
    largestSol: argmax(rows, (r) => r.sBps, tickerOrder),
    largestError: argmax(rows, (r) => r.S - r.deployed, tickerOrder),
    rule: "largestSol = argmax |s| over evaluated ticker-weekends; largestError = argmax |S − deployed call| (abstain = 0); ties → earlier weekend, then RULE.md ticker order",
  };
}
