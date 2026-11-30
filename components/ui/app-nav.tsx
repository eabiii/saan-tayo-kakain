"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const destinations = [
  { href: "/kain", label: "Kain", matches: (path: string) => path === "/" || path === "/kain" || path.startsWith("/sessions/") },
  { href: "/history", label: "History", matches: (path: string) => path.startsWith("/history") },
  { href: "/profile", label: "Profile", matches: (path: string) => path.startsWith("/profile") },
];

export function AppNav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-outline-variant bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex min-h-16 w-full max-w-5xl items-center justify-between gap-4 px-gutter">
        <Link className="inline-flex min-h-touch-target-min items-center font-display font-semibold text-primary" href="/">
          <span className="sm:hidden">STK</span>
          <span className="hidden sm:inline">Saan Tayo Kakain</span>
        </Link>
        <nav aria-label="Main navigation" className="flex items-center gap-1 sm:gap-3">
          {destinations.map((destination) => {
            const active = destination.matches(pathname);
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-touch-target-min items-center rounded-lg px-3 text-label-sm font-semibold sm:px-4 ${active ? "bg-primary-fixed text-on-primary-fixed" : "text-on-surface-variant"}`}
                href={destination.href}
                key={destination.href}
              >
                {destination.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
