/**
 * @module
 * Honest status chip for provider and scenario state.
 * The label is the status. Color repeats it and does not replace it.
 */
import type { ReactNode } from "react";

/** Visual tone. Pair `danger` with words like "Unavailable", not with color alone. */
export type StatusTone = "neutral" | "positive" | "attention" | "danger";

/** Props for `StatusPill`. */
export interface StatusPillProps {
  /** Visible status text, for example "Scenario-only" or "Not configured". */
  label: string;
  tone?: StatusTone;
  /** Optional extra detail, still text. */
  detail?: ReactNode;
}

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: "border-line bg-surface text-ink",
  positive: "border-forest bg-mint text-ink",
  attention: "border-copper bg-surface text-copper",
  danger: "border-error bg-surface text-error",
};

/**
 * A status label with a required text string.
 *
 * @param props - Label, tone, and optional detail.
 * @returns A paragraph-like span group. It does not call a provider.
 * Side effects: none.
 */
export function StatusPill({ label, tone = "neutral", detail }: StatusPillProps) {
  return (
    <span
      className={`inline-flex flex-wrap items-center gap-2 rounded-full border px-3 py-1 text-xs ${TONE_CLASS[tone]}`}
    >
      <span className="font-medium">{label}</span>
      {detail ? <span className="font-mono text-muted">{detail}</span> : null}
    </span>
  );
}
