/**
 * Presentation of a purchase-impact response.
 * Cents are copied from the server forecast. This file does not project cash.
 */
import type { PurchaseImpactResult } from "../../../lib/contracts/extension";

/** Exact sentence the popup shows beside every preview. */
export const PREVIEW_DISCLAIMER = "Hypothetical preview — no money moved or purchase placed.";

const VERDICT: Record<PurchaseImpactResult["affordability"], string> = {
  covered: "Covered under these assumptions",
  tradeoffs: "Tradeoffs — existing payments stay in the picture",
  not_safely_funded: "Not safely funded",
  insufficient_data: "Not enough information",
};

/** One day of protected cash, before the purchase and with it. Cents are integers. */
export interface TimelinePoint {
  date: string;
  beforeCents: number;
  afterCents: number;
}

/** Fields the result card renders. Dollars stay in cents until `formatCents`. */
export interface ImpactViewModel {
  verdict: string;
  disclaimer: string;
  safeBeforeCents: number | null;
  safeAfterCents: number | null;
  reasons: string[];
  timeline: TimelinePoint[];
}

/**
 * Selects the verdict, protected-cash before/after, reasons, and timeline points.
 *
 * @param result - Parsed `PurchaseImpactResult`. Forecast cents are the engine's.
 * @returns Display fields. `safeBeforeCents` is the lowest `protectedClosingCents` on the baseline forecast.
 * `safeAfterCents` is that minimum on the with-purchase forecast. A missing series is null.
 * @throws Never. An empty forecast is null and an empty timeline, not a guessed balance.
 * Side effects: none.
 */
export function viewPurchaseImpact(result: PurchaseImpactResult): ImpactViewModel {
  const afterByDate = new Map(
    result.withPurchaseForecast.map((point) => [point.date, point.protectedClosingCents]),
  );
  const timeline: TimelinePoint[] = [];
  for (const point of result.baselineForecast) {
    const afterCents = afterByDate.get(point.date);
    if (afterCents === undefined) continue;
    timeline.push({
      date: point.date,
      beforeCents: point.protectedClosingCents,
      afterCents,
    });
  }
  return {
    verdict: VERDICT[result.affordability],
    disclaimer: PREVIEW_DISCLAIMER,
    safeBeforeCents: lowestProtected(result.baselineForecast),
    safeAfterCents: lowestProtected(result.withPurchaseForecast),
    reasons: unique([
      ...result.rejectionReasons,
      ...result.warningCodes,
      ...result.candidateSummaries.map((candidate) => candidate.title),
    ]),
    timeline,
  };
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items)];
}

function lowestProtected(points: PurchaseImpactResult["baselineForecast"]): number | null {
  let min: number | null = null;
  for (const point of points) {
    if (min === null || point.protectedClosingCents < min) min = point.protectedClosingCents;
  }
  return min;
}
