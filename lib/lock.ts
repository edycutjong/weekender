// One seal run per block at a time. An exclusive-create lock file holding the owner's pid; a lock whose pid is no longer running is stale and cleared.
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";

export function pidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
}

/** Takes the lock or throws. Returns a release function (idempotent). `onStale` is told when a dead owner's lock is cleared. */
export function takeLock(lockFile: string, what: string, onStale: (msg: string) => void = () => {}): () => void {
  let fd: number;
  try {
    fd = openSync(lockFile, "wx"); // exclusive create: of two racing runs, exactly one gets past here
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    let l: { pid?: number; startedUtc?: string } = {};
    try { l = JSON.parse(readFileSync(lockFile, "utf8")); } catch { /* unreadable lock: treated as held unless its pid is provably dead */ }
    if (typeof l.pid !== "number" || pidAlive(l.pid)) throw new Error(`refusing: another seal run for ${what} is active (pid ${l.pid ?? "?"}, started ${l.startedUtc ?? "?"}; lock ${lockFile}). Let it finish; never run two at once.`);
    onStale(`a stale lock from pid ${l.pid} (${l.startedUtc}, no longer running) is cleared`);
    try { unlinkSync(lockFile); } catch (u) { if ((u as NodeJS.ErrnoException).code !== "ENOENT") throw u; }
    fd = openSync(lockFile, "wx"); // still exclusive: a run that took the lock in between wins, this one throws EEXIST
  }
  writeSync(fd, JSON.stringify({ pid: process.pid, startedUtc: new Date().toISOString() }) + "\n");
  closeSync(fd);
  let held = true;
  return () => { if (held) { try { unlinkSync(lockFile); } catch (u) { if ((u as NodeJS.ErrnoException).code !== "ENOENT") throw u; } } held = false; };
}
