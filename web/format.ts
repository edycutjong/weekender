// Shared display formatting (page, replay, share card). The decomposition is shown in whole bps so that it ADDS on screen:
// rest is printed as round(R) − round(s), never rounded separately (the unrounded values live in data/backtest.json).
export const sbps = (x: number | null | undefined, d = 0) => (x === null || x === undefined ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(x).toFixed(d)}`);
export const round0 = (x: number) => { const r = Math.sign(x) * Math.round(Math.abs(x)); return r === 0 ? 0 : r; };
export function decomposition(rBps: number, sBps: number) {
  const R = round0(rBps), s = round0(sBps);
  return { R, s, rest: R - s };
}
