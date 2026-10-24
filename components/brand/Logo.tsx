/**
 * @module
 * Wordmark. Fraunces is reserved for the landing headline, so the wordmark
 * uses the product sans. `inverse` is for the dark demo sidebar.
 */
import Link from "next/link";

/** `ink` on the warm canvas. `inverse` on the dark demo sidebar. */
export type LogoTone = "ink" | "inverse";

/**
 * Home link with the product name.
 *
 * @param props - `tone` flips the wordmark for dark surfaces. Defaults to `ink`.
 * @returns A link to `/`.
 * Side effects: navigation only, through Next.js.
 */
export function Logo({ tone = "ink" }: { tone?: LogoTone }) {
  const color = tone === "inverse" ? "text-canvas" : "text-ink";
  const mark = tone === "inverse" ? "text-mint" : "text-forest";
  return (
    <Link
      href="/"
      className={`inline-flex items-center gap-2 font-sans text-lg font-semibold tracking-tight ${color}`}
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className={`h-4 w-4 ${mark}`} fill="none">
        <path
          d="M4 14.5 10 4.5 16 14.5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path d="M7.2 11.5h5.6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
      Liquidity
    </Link>
  );
}
