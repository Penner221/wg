"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarIcon, CartIcon, HomeIcon, ScaleIcon, WalletIcon } from "./icons";

const TABS = [
  { href: "/", label: "Heute", Icon: HomeIcon, match: (p: string) => p === "/" },
  { href: "/plan", label: "Plan", Icon: CalendarIcon, match: (p: string) => p.startsWith("/plan") || p.startsWith("/dienst") },
  { href: "/einkauf", label: "Einkauf", Icon: CartIcon, match: (p: string) => p.startsWith("/einkauf") },
  { href: "/regeln", label: "Regeln", Icon: ScaleIcon, match: (p: string) => p.startsWith("/regeln") },
  { href: "/konto", label: "Konto", Icon: WalletIcon, match: (p: string) => p.startsWith("/konto") || p.startsWith("/admin") },
];

/** Bottom navigation, the way phone apps do it: five places, always in thumb reach. */
export function TabBar({ badges = {} }: { badges?: Record<string, number> }) {
  const path = usePathname();
  return (
    <nav
      aria-label="Hauptmenü"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <div className="mx-auto grid max-w-xl grid-cols-5">
        {TABS.map(({ href, label, Icon, match }) => {
          const active = match(path);
          const badge = badges[href];
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] ${
                active ? "font-semibold text-brand" : "font-medium text-muted hover:text-ink"
              }`}
            >
              <Icon size={24} strokeWidth={active ? 2 : 1.8} />
              {label}
              {badge ? (
                <span className="absolute top-2 left-1/2 ml-2 min-w-4 rounded-full bg-warn px-1 text-center text-[10px] leading-4 font-semibold text-white">
                  {badge}
                  <span className="sr-only"> offen</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
