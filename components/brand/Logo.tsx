/**
 * @module
 * Wordmark. Fraunces is reserved for the landing headline, so the wordmark
 * uses the product sans.
 */
import Link from "next/link";

/**
 * Home link with the product name.
 *
 * @returns A link to `/`.
 * Side effects: navigation only, through Next.js.
 */
export function Logo() {
  return (
    <Link href="/" className="font-sans text-lg font-semibold tracking-tight text-ink">
      Liquidity
    </Link>
  );
}
