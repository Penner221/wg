import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { TabBar } from "@/components/tab-bar";
import { currentMember } from "@/lib/data";
import { db } from "@/lib/db";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "WG-Putzplan",
  description: "Putzplan, Einkauf, Regeln und Strafkonto für unsere WG",
  appleWebApp: { title: "Putzplan", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#f7f7f5", viewportFit: "cover" };

/** Small counters on the tab bar: things that wait for someone. */
async function badges(): Promise<Record<string, number>> {
  const client = db();
  const [violations, proposals] = await Promise.all([
    client.from("violations").select("id", { count: "exact", head: true }).in("status", ["open", "disputed"]),
    client.from("house_rules").select("id", { count: "exact", head: true }).eq("status", "proposed"),
  ]);
  return { "/regeln": (violations.count ?? 0) + (proposals.count ?? 0) };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const me = await currentMember();
  return (
    <html lang="de" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-canvas font-sans text-ink">
        <main className={`mx-auto max-w-xl space-y-6 px-5 pt-[max(1.5rem,env(safe-area-inset-top))] ${me ? "pb-28" : "pb-10"}`}>
          {children}
        </main>
        {me && <TabBar badges={await badges()} />}
      </body>
    </html>
  );
}
