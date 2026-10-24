/**
 * @module
 * Compact label for a plan state or a risk flag.
 * The tone colors the chip. The text is required, so the state is not color-only.
 */
import type { ReactNode } from "react";

/** Tone names match the token roles: forest, copper, and error. */
export type BadgeTone = "neutral" | "positive" | "risk" | "danger";

/** Props for `Badge`. */
export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
}

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: "bg-canvas text-ink border-line",
  positive: "bg-mint text-ink border-forest",
  risk: "bg-canvas text-copper border-copper",
  danger: "bg-canvas text-error border-error",
};

/**
 * A small bordered label.
 *
 * @param props - Tone and the visible text.
 * @returns A span. It is not a button.
 * Side effects: none.
 */
export function Badge({ tone = "neutral", children }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${TONE_CLASS[tone]}`}
    >
      {children}
    </span>
  );
}
