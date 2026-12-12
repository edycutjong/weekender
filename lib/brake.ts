// A tiny in-memory request brake for the routes that spend a shared upstream key or RPC quota. It is PER SERVER INSTANCE (no database by design):
// on serverless it softens a burst on a warm instance, it is not a project-wide limit. The real limits are CoinGecko's 500 rpm and the RPC plan's.
export class Brake {
  private hits = new Map<string, number[]>();
  constructor(private readonly perKey: number, private readonly windowMs = 60_000, private readonly global = Infinity) {}
  /** true = allowed (and counted). Call it AFTER cheap validation so junk bodies never use a slot. */
  take(key: string, now = Date.now()): boolean {
    const mine = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    const all = this.global === Infinity ? 0 : [...this.hits.values()].reduce((n, a) => n + a.filter((t) => now - t < this.windowMs).length, 0);
    if (mine.length >= this.perKey || all >= this.global) { this.hits.set(key, mine); return false; }
    mine.push(now); this.hits.set(key, mine);
    if (this.hits.size > 2000) for (const [k, v] of this.hits) if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k);
    return true;
  }
}
export const clientKey = (req: Request) => (req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown").slice(0, 64);
