/**
 * @module
 * Landing footer. The root layout keeps a second disclaimer line.
 */
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

/**
 * Page footer for `/`.
 *
 * @returns Wordmark, disclaimer, and the architecture link.
 * Side effects: none.
 */
export function Footer() {
  return (
    <footer className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-6">
      <div className="flex items-center gap-4">
        <Logo />
        <p className="max-w-md text-sm text-muted">
          Prototype for Cal Hacks 13.0. Fictional data. Not financial, tax, or legal advice. No real
          money moves.
        </p>
      </div>
      <Link href="/how-built" className="text-sm text-ink hover:text-forest">
        How we built it
      </Link>
    </footer>
  );
}
