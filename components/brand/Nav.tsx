/**
 * @module
 * Minimal header for the three scaffold routes.
 * Agent C replaces the visual treatment. The hrefs stay `/`, `/demo`, and
 * `/how-built`. There is no login link because the demo must not require one.
 */
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

const LINKS = [
  { href: "/demo", label: "Try demo" },
  { href: "/how-built", label: "How we built it" },
] as const;

/**
 * Sticky header.
 *
 * @returns The top navigation. It does not read a session.
 * Side effects: none beyond rendering links.
 */
export function Nav() {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Logo />
        <nav aria-label="Primary" className="flex items-center gap-4 text-sm">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="text-ink hover:text-forest">
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
