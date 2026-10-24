/**
 * @module
 * Provenance and volatility label for one holding.
 *
 * The text states the data status. Color is not the only signal. A fixture
 * mark is never described as a live quote.
 */
import { Badge } from "@/components/ui";

/**
 * Scenario price and historical-volatility status.
 *
 * @param props - Price status from the liquidation response, and a volatility or null.
 * @returns Two badges. Volatility is omitted as a number when the engine withheld it.
 * Side effects: none.
 */
export function HoldingRiskBadge({
  priceStatus,
  volatility,
}: {
  priceStatus: "scenario" | "stale" | "unavailable";
  volatility: number | null;
}) {
  const priceLabel =
    priceStatus === "unavailable"
      ? "Price unavailable"
      : priceStatus === "stale"
        ? "Stale scenario mark"
        : "Scenario valuation";
  const volatilityLabel =
    volatility === null
      ? "Volatility unavailable"
      : `Historical vol ${(volatility * 100).toFixed(1)}%`;
  return (
    <span className="inline-flex flex-wrap gap-1.5" data-testid="holding-risk-badge">
      <Badge tone={priceStatus === "unavailable" ? "risk" : "neutral"}>{priceLabel}</Badge>
      <Badge tone="neutral">{volatilityLabel}</Badge>
    </span>
  );
}
