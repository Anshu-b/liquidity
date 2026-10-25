/**
 * @module
 * Sellable lots and existing credit lines, already filtered by policy.
 *
 * Hypothetical facilities and property equity are not returned here. The
 * strategy enumerator lists them as exclusions instead.
 */
import type { FundingKind, IsoDate } from "@/lib/contracts";
import { applyHoldingCaps, getEffectiveAssetRestrictions } from "@/lib/finance/assetPolicyRules";
import { parseQuantity, proceedsForQuantity } from "@/lib/finance/decimal";
import { applyRatio } from "@/lib/finance/money";
import { isRetirementAccount } from "@/lib/finance/snapshot";
import type { EngineSnapshot } from "@/lib/finance/types";

/** A lot the optimizer may sell, priced at the plan's mark. */
export interface SellableLot {
  lotId: string;
  holdingId: string;
  accountId: string;
  symbol: string;
  kind: Extract<FundingKind, "sell_security" | "sell_crypto">;
  acquiredOn: IsoDate;
  quantity: string;
  /** Fiat cents for one unit after an optional stress haircut. */
  unitPriceCents: number;
  /** Position value after the same haircut. */
  marketValueCents: number;
  /** Unstressed unit price. Collateral math subtracts this, not the haircut price. */
  unstressedUnitPriceCents: number;
  basisCents: number;
  /** `(market − basis) / market` at the plan's mark. Negative means a loss. */
  gainRatio: number;
  /**
   * True when an `avoid_selling` policy still allows this lot.
   * Absent means no soft preference applies.
   */
  avoidSelling?: boolean;
}

/** An existing line the policy allows the optimizer to draw. */
export interface DrawableLine {
  id: string;
  kind: Extract<FundingKind, "existing_credit_line" | "existing_heloc">;
  availableCents: number;
  apr: number;
  variable: boolean;
  maxLtv?: number;
  collateralAccountIds: readonly string[];
  executionEnabled: boolean;
}

/**
 * Lots that can be sold under the current policy and stress.
 * Stale or unavailable marks are omitted. A pledged holding is omitted.
 * Specific identification is required when a position has more than one lot.
 * Crypto is included only when `includeCrypto` is true; it is never treated as cash.
 *
 * @param snapshot - Normalized snapshot. `stressMarketDrop` of `0.25` haircuts the mark.
 * @param includeCrypto - True for the candidate that is allowed to sell scenario crypto.
 * @returns Lots sorted by gain ratio, then id. Losses come first.
 * Side effects: none.
 */
export function listSellableLots(snapshot: EngineSnapshot, includeCrypto: boolean): SellableLot[] {
  if (!snapshot.policy.allowSales) {
    return [];
  }
  const lots: SellableLot[] = [];
  for (const holding of snapshot.holdings) {
    const account = snapshot.accounts.find((candidate) => candidate.id === holding.accountId);
    if (!account || !account.fundingEligible || !account.includedInForecast) {
      continue;
    }
    if (snapshot.policy.protectRetirementAccounts && isRetirementAccount(account)) {
      continue;
    }
    if (holding.collateralPledged) {
      continue;
    }
    const verification = holding.observation.verification;
    if (verification === "stale" || verification === "unavailable") {
      continue;
    }
    const crypto = holding.assetKind === "crypto" || account.kind === "crypto";
    if (crypto && !includeCrypto) {
      continue;
    }
    if (
      !crypto &&
      holding.assetKind !== "stock" &&
      holding.assetKind !== "etf" &&
      holding.assetKind !== "bond"
    ) {
      continue;
    }
    const identifiable = holding.lots.filter((lot) => lot.eligibleForSpecificIdentification);
    const usable =
      identifiable.length > 0 ? identifiable : holding.lots.length === 1 ? holding.lots : [];
    const haircut = snapshot.stressMarketDrop > 0 ? 1 - snapshot.stressMarketDrop : 1;
    for (const lot of usable) {
      const unitPrice =
        haircut === 1 ? holding.unitPriceCents : applyRatio(holding.unitPriceCents, haircut);
      if (unitPrice <= 0) {
        continue;
      }
      const market = proceedsForQuantity(parseQuantity(lot.quantity), unitPrice);
      if (market <= 0) {
        continue;
      }
      lots.push({
        lotId: lot.id,
        holdingId: holding.id,
        accountId: account.id,
        symbol: holding.symbol,
        kind: crypto ? "sell_crypto" : "sell_security",
        acquiredOn: lot.acquiredOn,
        quantity: lot.quantity,
        unitPriceCents: unitPrice,
        marketValueCents: market,
        unstressedUnitPriceCents: holding.unitPriceCents,
        basisCents: lot.remainingCostBasisCents,
        gainRatio: (market - lot.remainingCostBasisCents) / market,
      });
    }
  }
  const ordered = lots.sort(
    (left, right) => left.gainRatio - right.gainRatio || left.lotId.localeCompare(right.lotId),
  );
  if (snapshot.assetPolicies.length === 0) return ordered;
  const restrictions = getEffectiveAssetRestrictions(snapshot, snapshot.assetPolicies);
  return applyHoldingCaps(ordered, restrictions);
}

/**
 * Existing credit lines and HELOCs the policy already allows.
 * A missing APR is omitted rather than priced at an invented rate.
 *
 * @param snapshot - Normalized snapshot.
 * @returns Lines in id order.
 * Side effects: none.
 */
export function listDrawableLines(snapshot: EngineSnapshot): DrawableLine[] {
  if (!snapshot.policy.allowBorrowing) {
    return [];
  }
  const lines: DrawableLine[] = [];
  for (const account of snapshot.accounts) {
    if (!account.fundingEligible || !account.includedInForecast) {
      continue;
    }
    if (
      account.kind !== "line_of_credit" &&
      account.creditFacility !== "heloc" &&
      account.creditFacility !== "sbloc"
    ) {
      continue;
    }
    if (account.kind === "credit_card") {
      continue;
    }
    if (account.apr === undefined || account.availableCreditCents === undefined) {
      continue;
    }
    if (account.observation.verification === "unavailable") {
      continue;
    }
    const heloc = account.creditFacility === "heloc";
    lines.push({
      id: account.id,
      kind: heloc ? "existing_heloc" : "existing_credit_line",
      availableCents: account.availableCreditCents,
      apr: account.apr,
      variable: account.creditTerms?.rateVariability === "variable",
      maxLtv: account.creditTerms?.maxLtv,
      collateralAccountIds: account.creditTerms?.collateralAccountIds ?? [],
      executionEnabled: account.executionEnabled,
    });
  }
  return lines.sort((left, right) => left.id.localeCompare(right.id));
}
