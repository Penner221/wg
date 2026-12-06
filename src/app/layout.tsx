import type { Metadata, Viewport } from "next";
import { NavLink } from "@/components/nav-link";
import { currentMember } from "@/lib/data";
import "./globals.css";

export const metadata: Metadata = {
  title: "WG-Putzplan",
  description: "Putzplan, Hinweise und Strafkonto für unsere WG",
  appleWebApp: { title: "Putzplan", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#fafaf9" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const me = await currentMember();
  return (
    <html lang="de" className="h-full antialiased">
      <body className="min-h-full bg-stone-50 text-stone-900">
        <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-xl items-center gap-5 px-4">
            <span className="mr-auto text-sm font-semibold tracking-tight">WG-Putzplan</span>
            {me && (
              <>
                <NavLink href="/">Übersicht</NavLink>
                <NavLink href="/regeln">Regeln</NavLink>
                <NavLink href="/konto">Strafkonto</NavLink>
                {me.is_admin && <NavLink href="/admin">Verwaltung</NavLink>}
              </>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-xl space-y-4 px-4 py-5">{children}</main>
      </body>
    </html>
  );
}
