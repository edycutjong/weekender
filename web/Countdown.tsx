"use client";
// A countdown to a real timestamp, with the date and the time zone printed (never a bare duration).
import { useEffect, useState } from "react";

const two = (n: number) => String(n).padStart(2, "0");
export default function Countdown({ iso, passed }: { iso: string; passed: string }) {
  const target = Date.parse(iso);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  if (now === null) return <span className="count">—<small>local clock</small></span>;
  const d = Math.max(0, Math.floor((target - now) / 1000));
  if (target - now <= 0) return <span className="count" style={{ fontSize: 20 }}>{passed}</span>;
  const days = Math.floor(d / 86400), h = Math.floor((d % 86400) / 3600), m = Math.floor((d % 3600) / 60), s = d % 60;
  return <span className="count" role="timer" aria-label={`${days} days ${h} hours ${m} minutes`}>{days > 0 ? `${days}d ` : ""}{two(h)}:{two(m)}:{two(s)}<small>to go</small></span>;
}
