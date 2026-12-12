// Small, dependency-free statistics used by the rule. Every function is exact arithmetic a judge can redo in a spreadsheet.

export const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
export const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : NaN);

/** Sample standard deviation (n − 1). NaN for fewer than 2 values. */
export function sd(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
}

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Quantile, linear interpolation between order statistics (Hyndman–Fan type 7; numpy / Excel PERCENTILE.INC default). */
export function quantile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const h = (s.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.min(s.length - 1, lo + 1);
  return s[lo] + (h - lo) * (s[hi] - s[lo]);
}

/** OLS slope through the origin: Σxy / Σx². NaN when Σx² = 0. */
export function olsOrigin(x: number[], y: number[]): number {
  let sxy = 0, sxx = 0;
  for (let i = 0; i < x.length; i++) { sxy += x[i] * y[i]; sxx += x[i] * x[i]; }
  return sxx > 0 ? sxy / sxx : NaN;
}

/** WLS slope through the origin with one regressor: Σwxy / Σwx². */
export function wlsOrigin1(x: number[], y: number[], w: number[]): number {
  let sxy = 0, sxx = 0;
  for (let i = 0; i < x.length; i++) { sxy += w[i] * x[i] * y[i]; sxx += w[i] * x[i] * x[i]; }
  return sxx > 0 ? sxy / sxx : NaN;
}

/**
 * WLS through the origin with two regressors: y ≈ a·x1 + c·x2, weights w.
 * Normal equations [Σw x1², Σw x1x2; Σw x1x2, Σw x2²]·[a; c] = [Σw x1 y; Σw x2 y], solved by Cramer's rule.
 * Returns null when the system is singular (relative determinant < 1e-12).
 */
export function wlsOrigin2(x1: number[], x2: number[], y: number[], w: number[]): { a: number; c: number } | null {
  let s11 = 0, s22 = 0, s12 = 0, s1y = 0, s2y = 0;
  for (let i = 0; i < y.length; i++) {
    s11 += w[i] * x1[i] * x1[i]; s22 += w[i] * x2[i] * x2[i]; s12 += w[i] * x1[i] * x2[i];
    s1y += w[i] * x1[i] * y[i]; s2y += w[i] * x2[i] * y[i];
  }
  const det = s11 * s22 - s12 * s12;
  if (!(s11 > 0 && s22 > 0) || Math.abs(det) < 1e-12 * s11 * s22) return null;
  return { a: (s1y * s22 - s12 * s2y) / det, c: (s11 * s2y - s12 * s1y) / det };
}

/** Seeded PRNG (mulberry32): the bootstrap seed is a frozen rule constant, so every interval reproduces bit for bit. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
