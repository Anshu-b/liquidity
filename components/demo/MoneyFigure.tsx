/**
 * @module
 * Sized money figure.
 *
 * `MoneyAmount` in `components/ui` is the primitive and has no size prop.
 * Dashboard totals need a larger mono figure, so this feature-local control
 * formats the same integer cents with `formatUsd`. A null slot renders
 * "Not computed" and never substitutes a number.
 */
import { cents, formatUsd } from "@/lib/contracts";

/** Visual size. All of them use IBM Plex Mono and tabular figures. */
export type MoneyFigureSize = "sm" | "md" | "lg" | "xl";

export type MoneyFigureTone = "ink" | "muted" | "forest" | "copper" | "inverse";

const SIZE_CLASS: Record<MoneyFigureSize, string> = {
  sm: "text-sm",
  md: "text-2xl",
  lg: "text-3xl",
  xl: "text-4xl sm:text-[2.75rem]",
};

const TONE_CLASS: Record<MoneyFigureTone, string> = {
  ink: "text-ink",
  muted: "text-muted",
  forest: "text-forest",
  copper: "text-copper",
  inverse: "text-canvas",
};

/**
 * Renders a cent amount, or an explicit gap when the engine has not published one.
 *
 * @param props - Cents, size, tone, and an accessible name.
 * @returns A `<data>` element, or a text gap when `amountCents` is null.
 * Side effects: none.
 */
export function MoneyFigure({
  amountCents,
  size = "md",
  tone = "ink",
  label,
  sign,
}: {
  amountCents: number | null;
  size?: MoneyFigureSize;
  tone?: MoneyFigureTone;
  label?: string;
  /** Prefixes a plus on inflows. Outflows stay unsigned, matching the panels. */
  sign?: "in";
}) {
  if (amountCents === null) {
    return <span className="text-sm font-medium text-muted">Not computed</span>;
  }
  const value = cents(amountCents);
  const text = sign === "in" ? `+${formatUsd(value)}` : formatUsd(value);
  return (
    <data
      value={value}
      aria-label={label}
      className={`font-mono font-medium tabular-nums tracking-tight ${SIZE_CLASS[size]} ${TONE_CLASS[tone]}`}
    >
      {text}
    </data>
  );
}
