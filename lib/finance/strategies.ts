/**
 * @module
 * Enumerates funding sources the policy actually allows.
 *
 * Checking above the floor, savings above the floor, eligible tax lots, and
 * existing credit lines are sources. Hypothetical HELOC and SBLOC rows are
 * excluded. Property equity is excluded. A source listing is not yet a plan.
 */
import type { ExcludedInstrument } from "@/lib/contracts";
import { getEffectiveAssetRestrictions } from "@/lib/finance/assetPolicyRules";
import { ASSUMPTION_IDS } from "@/lib/finance/assumptions";
import { listDrawableLines, listSellableLots } from "@/lib/finance/positions";
import {
  isRetirementAccount,
  normalizeSnapshot,
  primaryChecking,
  savingsAccounts,
} from "@/lib/finance/snapshot";
import type { ProjectionInput } from "@/lib/finance/types";

/** A source the optimizer may draw, already limited to what is usable. */
export interface FundingSource {
  id: string;
  kind:
    | "checking_cash"
    | "savings_transfer"
    | "sell_security"
    | "sell_crypto"
    | "existing_credit_line"
    | "existing_heloc";
  /** Maximum drawable cents after floors, settlement, and capacity. */
  availableCents: number;
  scenarioOnly: boolean;
  /** Why this source is usable. A sentence, not model prose. */
  reason: string;
}

/** Sources plus the instruments that were named and then refused. */
export interface FundingSourceSet {
  sources: FundingSource[];
  excluded: ExcludedInstrument[];
}

/**
 * Lists usable sources and the instruments the optimizer will not draw.
 *
 * @param snapshot - Accounts, policy, holdings, and hypothetical facilities for one persona.
 * @returns Usable sources and exclusions. Does not build full plans.
 * Side effects: none.
 */
export function enumerateFundingSources(snapshot: ProjectionInput): FundingSourceSet {
  const normalized = normalizeSnapshot(snapshot);
  const sources: FundingSource[] = [];
  const excluded: ExcludedInstrument[] = [];

  const checking = primaryChecking(normalized.accounts);
  if (checking?.fundingEligible && checking.balanceCents !== undefined) {
    const available = Math.max(0, checking.balanceCents - normalized.policy.checkingFloorCents);
    sources.push({
      id: checking.id,
      kind: "checking_cash",
      availableCents: available,
      scenarioOnly: false,
      reason: `${checking.name} can spend ${available} cents and still leave the ${normalized.policy.checkingFloorCents} cent floor.`,
    });
  }

  for (const account of savingsAccounts(normalized.accounts)) {
    if (!account.fundingEligible || account.balanceCents === undefined) {
      excluded.push({
        id: account.id,
        reason: `${account.name} is not an eligible savings source.`,
      });
      continue;
    }
    if (normalized.policy.protectRetirementAccounts && isRetirementAccount(account)) {
      excluded.push({
        id: account.id,
        reason: `${account.name} is protected as a retirement account.`,
      });
      continue;
    }
    const available = Math.max(0, account.balanceCents - normalized.policy.savingsFloorCents);
    sources.push({
      id: account.id,
      kind: "savings_transfer",
      availableCents: available,
      scenarioOnly: !account.executionEnabled,
      reason: `${account.name} can transfer ${available} cents and still leave the ${normalized.policy.savingsFloorCents} cent floor. Settlement takes one business day.`,
    });
  }

  if (!normalized.policy.allowSales) {
    for (const account of normalized.accounts) {
      if (account.kind === "brokerage" || account.kind === "crypto" || account.kind === "stock") {
        excluded.push({
          id: account.id,
          reason: `${account.name} is not sold because the policy disallows sales.`,
        });
      }
    }
  } else {
    for (const lot of listSellableLots(normalized, true)) {
      sources.push({
        id: lot.lotId,
        kind: lot.kind,
        availableCents: lot.marketValueCents,
        scenarioOnly: true,
        reason:
          lot.kind === "sell_crypto"
            ? `${lot.symbol} can be sold in the scenario for about ${lot.marketValueCents} cents. It is not cash and it is not collateral.`
            : `Lot ${lot.lotId} (${lot.symbol}) can be sold for about ${lot.marketValueCents} cents. Basis is ${lot.basisCents} cents, which is not the tax.`,
      });
    }
    for (const holding of normalized.holdings) {
      if (
        holding.observation.verification === "stale" ||
        holding.observation.verification === "unavailable"
      ) {
        excluded.push({
          id: holding.id,
          reason: `${holding.symbol} is ${holding.observation.verification}, so it is not priced into a sale.`,
        });
      }
      if (holding.collateralPledged) {
        excluded.push({
          id: holding.id,
          reason: `${holding.symbol} is already pledged and is not also sold as a free position.`,
        });
      }
    }
  }

  if (!normalized.policy.allowBorrowing) {
    for (const account of normalized.accounts) {
      if (
        account.kind === "line_of_credit" ||
        account.creditFacility === "heloc" ||
        account.creditFacility === "sbloc"
      ) {
        excluded.push({
          id: account.id,
          reason: `${account.name} is not drawn because the policy disallows borrowing.`,
        });
      }
    }
  } else {
    for (const line of listDrawableLines(normalized)) {
      sources.push({
        id: line.id,
        kind: line.kind,
        availableCents: line.availableCents,
        scenarioOnly: !line.executionEnabled,
        reason: `${line.id} can draw up to ${line.availableCents} cents at the stated APR. A 25% collateral stress still applies.`,
      });
    }
  }

  if (normalized.assetPolicies.length > 0) {
    const restrictions = getEffectiveAssetRestrictions(normalized, normalized.assetPolicies);
    for (const row of restrictions.holdings) {
      if (!row.excludeFromNewCollateral) continue;
      excluded.push({
        id: row.holdingId,
        reason: row.alreadyPledged
          ? `${row.instrumentKey} is protected from sale. It is already pledged, so a lender may still liquidate it. It is not offered as new collateral.`
          : `${row.instrumentKey} is protected and is excluded from new collateral proposals.`,
      });
    }
  }
  for (const facility of normalized.hypotheticalFacilities) {
    excluded.push({
      id: facility.id,
      reason: facility.disclosure,
    });
  }
  for (const property of normalized.properties) {
    const value = property.estimatedValueCents ?? property.purchasePriceCents;
    const equity = value - property.outstandingMortgageCents;
    excluded.push({
      id: property.id,
      reason: `Property equity of ${equity} cents is wealth, not cash that can meet a due date. ${ASSUMPTION_IDS.propertyNotCash}.`,
    });
  }
  for (const account of normalized.accounts) {
    if (!account.fundingEligible && !excluded.some((row) => row.id === account.id)) {
      excluded.push({
        id: account.id,
        reason: `${account.name} is visible and fundingEligible is false, so the optimizer does not draw it.`,
      });
    }
  }

  return { sources, excluded };
}
