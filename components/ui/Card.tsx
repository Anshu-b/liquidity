/**
 * @module
 * Surface panel for a financial figure or a short explanation.
 * White surface, 1px line, 16px radius, no drop shadow.
 */
import type { ReactNode } from "react";

/** Props for `Card`. `eyebrow` is a short mono label above the title. */
export interface CardProps {
  title?: string;
  eyebrow?: string;
  children: ReactNode;
  className?: string;
}

/**
 * A labeled panel.
 *
 * @param props - Optional eyebrow, optional title, and body content.
 * @returns A section element. It does not fetch data.
 * Side effects: none.
 */
export function Card({ title, eyebrow, children, className = "" }: CardProps) {
  return (
    <section className={`rounded-2xl border border-line bg-surface p-5 text-ink ${className}`}>
      {eyebrow ? (
        <p className="font-mono text-xs uppercase tracking-wide text-muted">{eyebrow}</p>
      ) : null}
      {title ? <h2 className="mt-1 text-xl font-semibold tracking-tight">{title}</h2> : null}
      <div className={title || eyebrow ? "mt-3" : undefined}>{children}</div>
    </section>
  );
}
