// One seal run per block at a time. An exclusive-create lock file holding the owner's pid; a lock whose pid is no longer running is stale and cleared.
import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";

export function pidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
}

/** Takes the lock or throws. Returns a release function (idempotent). `onStale` is told when a dead owner's lock is cleared. */
export function takeLock(lockFile: string, what: string, onStale: (msg: string) => void = () => {}): () => void {
  if (existsSync(lockFile)) {
    let l: { pid?: number; startedUtc?: string } = {};
    try { l = JSON.parse(readFileSync(lockFile, "utf8")); } catch { /* unreadable lock: treated as held unless its pid is provably dead */ }
    if (typeof l.pid !== "number" || pidAlive(l.pid)) throw new Error(`refusing: another seal run for ${what} is active (pid ${l.pid ?? "?"}, started ${l.startedUtc ?? "?"}; lock ${lockFile}). Let it finish; never run two at once.`);
    onStale(`a stale lock from pid ${l.pid} (${l.startedUtc}, no longer running) is cleared`);
    unlinkSync(lockFile);
  }
  const fd = openSync(lockFile, "wx"); // exclusive create: of two racing runs, exactly one gets past here
  writeSync(fd, JSON.stringify({ pid: process.pid, startedUtc: new Date().toISOString() }) + "\n");
  closeSync(fd);
  let held = true;
  return () => { if (held && existsSync(lockFile)) unlinkSync(lockFile); held = false; };
}
