/**
 * @module
 * Lock glyph for a protected node. Decorative; the button name carries the words.
 */

/**
 * A small lock.
 *
 * @returns An inline SVG. It is hidden from assistive tech.
 * Side effects: none.
 */
export function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="shrink-0">
      <rect
        x="2.5"
        y="6"
        width="9"
        height="6.5"
        rx="1.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
      />
      <path
        d="M4.5 6V4.25a2.5 2.5 0 0 1 5 0V6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
      />
    </svg>
  );
}
