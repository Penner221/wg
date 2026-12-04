"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Header link that is underlined while its section is open. */
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" || path.startsWith("/dienst") : path.startsWith(href);
  return (
    <Link
      href={href}
      className={`border-b-2 py-3 text-sm ${
        active ? "border-stone-900 font-medium text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800"
      }`}
    >
      {children}
    </Link>
  );
}
