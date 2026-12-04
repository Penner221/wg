import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "WG-Putzplan",
  description: "Putzplan, Hinweise und Strafkonto für unsere WG",
};

export const viewport: Viewport = { themeColor: "#0f766e" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="de" className="h-full antialiased">
      <body className="min-h-full bg-stone-100 text-stone-900">
        <header className="sticky top-0 z-10 bg-teal-700 text-white shadow">
          <nav className="mx-auto flex max-w-xl items-center gap-4 px-4 py-3 text-sm font-medium">
            <Link href="/" className="mr-auto text-base font-bold">🧽 Putzplan</Link>
            <Link href="/">Übersicht</Link>
            <Link href="/konto">Strafkonto</Link>
            <Link href="/admin">Admin</Link>
          </nav>
        </header>
        <main className="mx-auto max-w-xl space-y-4 px-4 py-5">{children}</main>
      </body>
    </html>
  );
}
