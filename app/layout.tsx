/**
 * @module
 * Root layout. Loads DM Sans, Fraunces, and IBM Plex Mono and applies the
 * canvas background. Every route shares the disclaimer that this prototype
 * does not move real money.
 */
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DM_Sans, Fraunces, IBM_Plex_Mono } from "next/font/google";
import { Nav } from "@/components/brand/Nav";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Liquidity",
    template: "%s · Liquidity",
  },
  description:
    "Liquidity compares ways to fund an upcoming obligation. This hackathon prototype uses fictional personas and does not move real money.",
};

/**
 * Root shell.
 *
 * @param props - `children` is the active route.
 * @returns The document body with fonts, navigation, and the fictional-demo footer.
 * Side effects: none. Fonts are loaded by Next at build time.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${dmSans.variable} ${fraunces.variable} ${plexMono.variable}`}>
      <body className="min-h-screen bg-canvas font-sans text-ink antialiased">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <Nav />
        <main id="content" className="w-full">
          {children}
        </main>
        <footer className="border-t border-line px-4 py-6 text-sm text-muted sm:px-6">
          <p className="mx-auto max-w-[1280px]">
            Fictional demo for Cal Hacks. Liquidity does not move real money, place trades, or
            approve loans. Integrations: CREAO · Capital One Nessie · Alpaca · Claude — live when
            configured, labeled fixtures otherwise.
          </p>
        </footer>
      </body>
    </html>
  );
}
