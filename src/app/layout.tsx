import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { currentMember } from "@/lib/data";
import "./globals.css";

export const metadata: Metadata = {
  title: "WG-Putzplan",
  description: "Putzplan, Hinweise und Strafkonto für unsere WG",
  appleWebApp: { title: "Putzplan", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#0f766e" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const me = await currentMember();
  return (
    <html lang="de" className="h-full antialiased">
      <body className="min-h-full bg-stone-100 text-stone-900">
        <header className="mx-auto flex max-w-xl items-center px-5 pt-4">
          <Link href="/" className="mr-auto font-bold text-teal-700">🧽 Putzplan</Link>
          {me?.is_admin && (
            <Link href="/admin" aria-label="Admin" className="rounded-full p-2 text-stone-500 hover:bg-stone-200">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </Link>
          )}
        </header>
        <main className="mx-auto max-w-xl space-y-4 px-4 pt-3 pb-28">{children}</main>
        {me && (
          <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
            <div className="mx-auto flex max-w-xl">
              <Link href="/" className="flex flex-1 flex-col items-center py-2 text-xs font-medium text-teal-700">
                <span className="text-xl" aria-hidden="true">🏠</span>Übersicht
              </Link>
              <Link href="/konto" className="flex flex-1 flex-col items-center py-2 text-xs font-medium text-teal-700">
                <span className="text-xl" aria-hidden="true">💸</span>Strafkonto
              </Link>
            </div>
          </nav>
        )}
      </body>
    </html>
  );
}
