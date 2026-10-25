/**
 * @module
 * Provenance and volatility label for one holding.
 *
 * The text states fixture or live. Color is not the only signal. A fixture
 * mark is never described as a live quote.
 */
import { Badge } from "@/components/ui";
import { provenancePriceLabel, type PriceBadgeStatus } from "@/components/demo/policyCopy";

/**
 * Price provenance and historical-volatility status.
 *
 * @param props - Provenance, price status, and a volatility or null.
 * @returns Two badges. Volatility is a gap when the engine withheld it.
 * Side effects: none.
 */
export function HoldingRiskBadge({
  provenance,
  priceStatus,
  volatility,
}: {
  provenance: "fixture" | "live";
  priceStatus: PriceBadgeStatus;
  volatility: number | null;
}) {
  const priceLabel = provenancePriceLabel(provenance, priceStatus);
  const volatilityLabel =
    volatility === null
      ? "Volatility unavailable"
      : `Historical vol ${(volatility * 100).toFixed(1)}%`;
  return (
    <span
      className="inline-flex flex-wrap gap-1.5"
      data-testid="holding-risk-badge"
      data-provenance={provenance}
    >
      <Badge tone={priceStatus === "unavailable" || provenance === "live" ? "risk" : "neutral"}>
        {priceLabel}
      </Badge>
      <Badge tone="neutral">{volatilityLabel}</Badge>
    </span>
  );
}
