"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "The Call" },
  { href: "/weekends", label: "Weekends" },
  { href: "/method", label: "Method" },
  { href: "/ledger", label: "Ledger" },
  { href: "/seal", label: "Seal mine" },
  { href: "/me", label: "My exposure" },
  { href: "/judge", label: "For judges" },
];
export default function Nav() {
  const p = usePathname();
  return (
    <nav className="nav" aria-label="Primary">
      {LINKS.map((l) => <Link key={l.href} href={l.href} aria-current={p === l.href ? "page" : undefined}>{l.label}</Link>)}
    </nav>
  );
}
