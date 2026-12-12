// CoinGecko Pro API client: server-side only, rate-limited, every call logged.
// Key: COINGECKO_API_KEY from the environment, else ~/.config/coingecko/coingecko.env (never from the repo).
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const CG_BASE = "https://pro-api.coingecko.com/api/v3";

export function loadKey(): string {
  if (process.env.COINGECKO_API_KEY) return process.env.COINGECKO_API_KEY.trim();
  const p = join(homedir(), ".config", "coingecko", "coingecko.env");
  if (existsSync(p)) {
    const m = readFileSync(p, "utf8").match(/^\s*COINGECKO_API_KEY\s*=\s*"?([^"\n]+)"?/m);
    if (m) return m[1].trim();
  }
  throw new Error("COINGECKO_API_KEY not set (env or ~/.config/coingecko/coingecko.env)");
}

export interface CallLog {
  path: string; // endpoint path with query, key never included
  status: number;
  ms: number;
  attempt: number;
  at: string;
}

export class CoinGecko {
  readonly log: CallLog[] = [];
  private key: string;
  private nextSlot = 0;
  private readonly minGapMs: number;
  count429 = 0;

  constructor(opts: { rpm?: number; key?: string } = {}) {
    this.key = opts.key ?? loadKey();
    this.minGapMs = Math.ceil(60_000 / (opts.rpm ?? 400));
  }

  private async slot(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.nextSlot);
    this.nextSlot = at + this.minGapMs;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  }

  /** GET a path (with query) and return parsed JSON. Retries 429/5xx with backoff. */
  async get<T = any>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    const qs = Object.entries(params)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join("&");
    const rel = qs ? `${path}?${qs}` : path;
    for (let attempt = 1; attempt <= 6; attempt++) {
      await this.slot();
      const t0 = Date.now();
      let status = 0;
      try {
        const res = await fetch(CG_BASE + rel, {
          headers: { accept: "application/json", "x-cg-pro-api-key": this.key },
        });
        status = res.status;
        this.log.push({ path: rel, status, ms: Date.now() - t0, attempt, at: new Date(t0).toISOString() });
        if (res.ok) return (await res.json()) as T;
        if (status === 429) this.count429++;
        if (status === 429 || status >= 500) {
          await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
          continue;
        }
        const body = (await res.text()).slice(0, 300);
        throw new CgError(status, rel, body);
      } catch (e) {
        if (e instanceof CgError) throw e;
        this.log.push({ path: rel, status, ms: Date.now() - t0, attempt, at: new Date(t0).toISOString() });
        if (attempt === 6) throw e;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
      }
    }
    throw new Error(`CoinGecko: retries exhausted for ${rel}`);
  }

  summary() {
    const ok = this.log.filter((l) => l.status >= 200 && l.status < 300).length;
    return { requests: this.log.length, ok, http429: this.count429, other: this.log.length - ok - this.count429 };
  }
}

export class CgError extends Error {
  constructor(public status: number, public path: string, public body: string) {
    super(`CoinGecko HTTP ${status} on ${path}: ${body}`);
  }
}
