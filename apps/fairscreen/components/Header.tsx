"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ModeBadge } from "./ModeBadge";

const NAV = [
  { href: "/", label: "New test" },
  { href: "/byo", label: "Test one CV" },
  { href: "/history", label: "Records" },
  { href: "/evidence", label: "Evidence" },
];

export function Header() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <header className="top no-print">
      <div className="top-inner">
        <Link href="/" className="mark">
          FairScreen
        </Link>
        <nav className="top-nav">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={active(n.href) ? "on" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <ModeBadge />
      </div>
    </header>
  );
}
