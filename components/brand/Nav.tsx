/**
 * @module
 * Marketing header for `/` and `/how-built`.
 * The demo route paints its own shell, so this header steps out of the way
 * there. There is no login link: `/demo` stays anonymous.
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { ButtonLink } from "@/components/ui";

const LINKS = [
  { href: "/#product", label: "Product" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/how-built", label: "How we built it" },
] as const;

/**
 * Sticky marketing header.
 *
 * @returns The header, or nothing on `/demo`.
 * Side effects: reads the pathname. It does not read a session.
 */
export function Nav() {
  const pathname = usePathname();
  if (pathname.startsWith("/demo")) {
    return null;
  }

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Logo />
        <nav aria-label="Primary" className="flex items-center gap-3 sm:gap-6">
          <ul className="hidden items-center gap-6 text-sm md:flex">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="text-ink hover:text-forest">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <details className="relative md:hidden">
            <summary className="cursor-pointer list-none rounded-xl border border-line bg-surface px-3 py-2 text-sm">
              Menu
            </summary>
            <ul className="absolute right-0 z-30 mt-2 w-48 rounded-2xl border border-line bg-surface p-2 text-sm shadow-sm">
              {LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="block rounded-xl px-3 py-2 hover:bg-canvas">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
          <ButtonLink href="/demo">Try demo</ButtonLink>
        </nav>
      </div>
    </header>
  );
}
