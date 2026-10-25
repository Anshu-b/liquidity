/**
 * @module
 * Portfolio guardrails. Pure. No clock, no network, no I/O.
 *
 * `getEffectiveAssetRestrictions` merges overlapping policies. The most
 * restrictive rule wins. `validateSaleLegs` sums units across every leg and
 * fails closed when a cap cannot be verified. A2 passes the returned
 * `restrictions` object in. It does not re-derive precedence.
 *
 * Units are decimal strings. An empty policy list leaves every holding
 * unrestricted. Callers that omit policies keep the pre-guardrail plan.
 */
import type { Holding } from "@/lib/contracts";
import type {
  AssetPolicy,
  AssetRule,
  EffectiveAssetRestrictions,
  HoldingSaleRestriction,
} from "@/lib/contracts";
import { canonicalInstrumentKey, instrumentKeyForHolding } from "@/lib/contracts";
import { formatQuantity, parseQuantity, proceedsForQuantity } from "@/lib/finance/decimal";
import { roundDiv } from "@/lib/finance/money";
import { quantityForProceeds } from "@/lib/finance/taxLots";

/**
 * Precedence, most restrictive first.
 * A later rule does not weaken an earlier one. `avoid_selling` is a preference
 * and is not a hard failure by itself.
 */
export const ASSET_RULE_PRECEDENCE = [
  "never_sell",
  "min_units_held",
  "approval_required",
  "avoid_selling",
] as const satisfies readonly AssetRule[];

/** One proposed sale. Units are a decimal string and are summed per holding. */
export interface SaleLegInput {
  holdingId: string;
  instrumentKey: string;
  lotId: string;
  /** Decimal quantity. Summed with every other leg before the floor is checked. */
  unitsToSell: string;
}

/** A hard failure. `code` is the API error code the gateway returns. */
export interface SaleLegViolation {
  code:
    | "POLICY_ASSET_PROTECTED"
    | "POLICY_MIN_HOLDING"
    | "POLICY_AMBIGUOUS_ASSET"
    | "POLICY_CONFIRMATION_REQUIRED";
  holdingId: string;
  instrumentKey: string;
  message: string;
}

/** A soft preference or an approval flag. The leg may still be proposed. */
export interface SaleLegWarning {
  code: "POLICY_AVOID_SELLING" | "POLICY_APPROVAL_REQUIRED";
  holdingId: string;
  instrumentKey: string;
  message: string;
}

/**
 * Result of checking every sale leg together.
 * `ok` is false when any hard rule fails. Warnings do not clear `ok`.
 */
export interface SaleLegValidation {
  ok: boolean;
  violations: SaleLegViolation[];
  warnings: SaleLegWarning[];
}

/** Snapshot slice the restriction pass reads. Accounts are optional. */
export interface AssetRestrictionSnapshot {
  holdings: readonly Holding[];
}

/** A lot row the cap pass can shrink without knowing the optimizer's lot type. */
export interface CappableLot {
  holdingId: string;
  quantity: string;
  basisCents: number;
  unitPriceCents: number;
  marketValueCents: number;
}

const RULE_RANK: Record<AssetRule, number> = {
  never_sell: 4,
  min_units_held: 3,
  approval_required: 2,
  avoid_selling: 1,
};

/**
 * Merges enabled policies onto the snapshot's holdings.
 *
 * @param snapshot - Holdings the plan can see. Units are decimal strings.
 * @param policies - Confirmed policies. Disabled and soft-deleted rows are ignored.
 *   Pass an empty array when the session has no restrictions.
 * @returns A plain object. `status` is `failed_closed` when a policy matches
 *   nothing, disagrees on instrument kind, or a restricted quantity cannot be
 *   parsed. Holdings with a null cap must not be sold. Other holdings keep
 *   their own caps. The same inputs always return the same object.
 * Side effects: none.
 */
export function getEffectiveAssetRestrictions(
  snapshot: AssetRestrictionSnapshot,
  policies: readonly AssetPolicy[],
): EffectiveAssetRestrictions {
  const active = policies.filter((policy) => policy.enabled && policy.deletedAt === undefined);
  const unresolved = new Set<string>();
  let ambiguous = false;
  const holdings = [...snapshot.holdings].sort((left, right) => left.id.localeCompare(right.id));
  const seen = new Set<string>();
  for (const holding of holdings) {
    if (seen.has(holding.id)) {
      ambiguous = true;
    }
    seen.add(holding.id);
  }

  const rows: HoldingSaleRestriction[] = holdings.map((holding) =>
    restrictHolding(holding, active, unresolved, () => {
      ambiguous = true;
    }),
  );
  for (const policy of active) {
    const matched = holdings.some((holding) => {
      try {
        return policyMatches(policy, holding, instrumentKeyForHolding(holding));
      } catch {
        return false;
      }
    });
    if (!matched) unresolved.add(policy.instrumentKey);
  }

  const grouped = new Map<string, HoldingSaleRestriction[]>();
  for (const row of rows) {
    const list = grouped.get(row.groupId) ?? [];
    list.push(row);
    grouped.set(row.groupId, list);
  }
  for (const group of grouped.values()) {
    applyGroupCap(group);
  }

  return {
    status: ambiguous || unresolved.size > 0 ? "failed_closed" : "ok",
    failureCode: ambiguous ? "POLICY_AMBIGUOUS_ASSET" : null,
    unresolvedInstrumentKeys: [...unresolved].sort(),
    holdings: rows,
  };
}

/**
 * Checks sale legs against the same merge `getEffectiveAssetRestrictions` uses.
 * Units are summed across every leg before a minimum is applied. An empty
 * policy list accepts every leg. A leg whose instrument key does not match the
 * holding is `POLICY_AMBIGUOUS_ASSET`. A blocked instrument is
 * `POLICY_ASSET_PROTECTED`. A floor breach is `POLICY_MIN_HOLDING`.
 *
 * @param legs - Proposed sales. Quantities are decimal strings.
 * @param holdings - Holdings the legs must reference.
 * @param policies - Confirmed policies. Empty means no restriction.
 * @returns Violations and soft warnings. `ok` is false when any violation exists.
 *   Does not throw for a policy breach. A negative or unparsable quantity on a
 *   restricted holding is a violation, not a clamped sale.
 * Side effects: none.
 */
export function validateSaleLegs(
  legs: readonly SaleLegInput[],
  holdings: readonly Holding[],
  policies: readonly AssetPolicy[],
): SaleLegValidation {
  if (policies.length === 0 || legs.length === 0) {
    return { ok: true, violations: [], warnings: [] };
  }
  const restrictions = getEffectiveAssetRestrictions({ holdings }, policies);
  const byHolding = new Map(restrictions.holdings.map((row) => [row.holdingId, row]));
  const violations: SaleLegViolation[] = [];
  const warnings: SaleLegWarning[] = [];
  const soldByGroup = new Map<string, bigint>();
  const touched = new Map<string, SaleLegInput>();

  for (const leg of legs) {
    const holding = holdings.find((row) => row.id === leg.holdingId);
    if (!holding) {
      violations.push({
        code: "POLICY_ASSET_PROTECTED",
        holdingId: leg.holdingId,
        instrumentKey: leg.instrumentKey,
        message: `POLICY_ASSET_PROTECTED: holding ${leg.holdingId} is not in the snapshot, so the sale is refused.`,
      });
      continue;
    }
    let canonical: string;
    try {
      canonical = instrumentKeyForHolding(holding);
    } catch {
      violations.push({
        code: "POLICY_AMBIGUOUS_ASSET",
        holdingId: holding.id,
        instrumentKey: leg.instrumentKey,
        message: "POLICY_AMBIGUOUS_ASSET: the holding symbol could not be canonicalized.",
      });
      continue;
    }
    if (leg.instrumentKey !== canonical) {
      violations.push({
        code: "POLICY_AMBIGUOUS_ASSET",
        holdingId: holding.id,
        instrumentKey: leg.instrumentKey,
        message: `POLICY_AMBIGUOUS_ASSET: ${leg.instrumentKey} does not match ${canonical}.`,
      });
      continue;
    }
    if (restrictions.unresolvedInstrumentKeys.includes(leg.instrumentKey)) {
      violations.push({
        code: "POLICY_AMBIGUOUS_ASSET",
        holdingId: holding.id,
        instrumentKey: leg.instrumentKey,
        message: `POLICY_AMBIGUOUS_ASSET: ${leg.instrumentKey} is not a unique confirmed instrument.`,
      });
      continue;
    }
    const row = byHolding.get(holding.id);
    if (!row || row.groupMaxUnitsSellable === null || row.maxUnitsSellable === null) {
      violations.push({
        code: row?.reasonCodes.includes("POLICY_AMBIGUOUS_ASSET")
          ? "POLICY_AMBIGUOUS_ASSET"
          : "POLICY_ASSET_PROTECTED",
        holdingId: holding.id,
        instrumentKey: canonical,
        message: `POLICY_ASSET_PROTECTED: ${canonical} cannot be sold because its units or its rule could not be verified.`,
      });
      continue;
    }
    let ticks: bigint;
    try {
      ticks = parseQuantity(leg.unitsToSell);
    } catch {
      violations.push({
        code: "POLICY_MIN_HOLDING",
        holdingId: holding.id,
        instrumentKey: canonical,
        message: `POLICY_MIN_HOLDING: quantity ${leg.unitsToSell} on ${canonical} is not a decimal string.`,
      });
      continue;
    }
    if (ticks <= 0n) continue;
    soldByGroup.set(row.groupId, (soldByGroup.get(row.groupId) ?? 0n) + ticks);
    touched.set(holding.id, leg);
  }

  const reported = new Set<string>();
  for (const [holdingId, leg] of touched) {
    const row = byHolding.get(holdingId);
    if (!row || reported.has(row.groupId)) continue;
    const sold = soldByGroup.get(row.groupId) ?? 0n;
    let cap: bigint | null = null;
    try {
      cap = row.groupMaxUnitsSellable === null ? null : parseQuantity(row.groupMaxUnitsSellable);
    } catch {
      cap = null;
    }
    if (cap === null || sold > cap) {
      reported.add(row.groupId);
      const code = row.rule === "min_units_held" ? "POLICY_MIN_HOLDING" : "POLICY_ASSET_PROTECTED";
      violations.push({
        code,
        holdingId,
        instrumentKey: leg.instrumentKey,
        message:
          code === "POLICY_MIN_HOLDING"
            ? `POLICY_MIN_HOLDING: selling ${formatQuantity(sold)} of ${leg.instrumentKey} leaves fewer than ${row.minUnitsHeld ?? "the required"} units.`
            : `POLICY_ASSET_PROTECTED: ${leg.instrumentKey} is blocked by ${row.rule}.`,
      });
      continue;
    }
    if (row.approvalRequired) {
      warnings.push({
        code: "POLICY_APPROVAL_REQUIRED",
        holdingId,
        instrumentKey: leg.instrumentKey,
        message: `${leg.instrumentKey} can be proposed and still needs approval. No order is submitted.`,
      });
    }
    if (row.avoidSelling) {
      warnings.push({
        code: "POLICY_AVOID_SELLING",
        holdingId,
        instrumentKey: leg.instrumentKey,
        message: `Preference not satisfied: ${leg.instrumentKey} is marked avoid selling.`,
      });
    }
  }

  return { ok: violations.length === 0, violations, warnings };
}

/**
 * Shrinks lot quantities to the group cap, in the order given.
 * A full-size lot is returned unchanged, including its basis. A partial cap
 * receives a proportional basis so a later sale does not treat the cap as the
 * whole lot. Lots whose cap is zero or unverified are omitted.
 *
 * @param lots - Lots already ordered the way the optimizer sells them.
 * @param restrictions - Output of `getEffectiveAssetRestrictions`.
 * @returns The lots that may still be sold, with `avoidSelling` set.
 * Side effects: none. Does not mutate `lots`.
 */
export function applyHoldingCaps<T extends CappableLot>(
  lots: readonly T[],
  restrictions: EffectiveAssetRestrictions,
): (T & { avoidSelling: boolean })[] {
  const byHolding = new Map(restrictions.holdings.map((row) => [row.holdingId, row]));
  const budget = new Map<string, bigint | null>();
  const capped: (T & { avoidSelling: boolean })[] = [];
  for (const lot of lots) {
    const row = byHolding.get(lot.holdingId);
    if (!row) {
      capped.push({ ...lot, avoidSelling: false });
      continue;
    }
    if (!budget.has(row.groupId)) {
      budget.set(row.groupId, parseCap(row.groupMaxUnitsSellable));
    }
    const left = budget.get(row.groupId) ?? null;
    if (left === null) continue;
    let have: bigint;
    try {
      have = parseQuantity(lot.quantity);
    } catch {
      continue;
    }
    const take = have < left ? have : left;
    budget.set(row.groupId, left - take);
    if (take <= 0n) continue;
    if (take === have) {
      capped.push({ ...lot, avoidSelling: row.avoidSelling });
      continue;
    }
    const basis = Number(roundDiv(BigInt(lot.basisCents) * take, have));
    const market = proceedsForQuantity(take, lot.unitPriceCents);
    capped.push({
      ...lot,
      quantity: formatQuantity(take),
      basisCents: basis,
      marketValueCents: market,
      avoidSelling: row.avoidSelling,
    });
  }
  return capped;
}

/**
 * Rebuilds sale legs from funding actions. `sourceId` is the lot id.
 *
 * An action stores cents, not ticks. Many tick counts round to the same cent
 * proceeds. The rebuilt quantity is the smallest tick count whose rounded
 * proceeds equal the action. A larger count that does not raise another cent
 * is not treated as a bigger sale. Proceeds that no quantity inside the lot
 * can explain are unverified and fail closed.
 *
 * @param actions - Plan actions. Only `sell_security` and `sell_crypto` are legs.
 * @param holdings - Holdings that own the lots.
 * @returns Legs and the holding ids whose quantity could not be reconstructed.
 * Side effects: none.
 */
export function saleLegsFromActions(
  actions: readonly { kind: string; sourceId: string; amountCents: number }[],
  holdings: readonly Holding[],
): { legs: SaleLegInput[]; unverifiedHoldingIds: string[] } {
  const legs: SaleLegInput[] = [];
  const unverified: string[] = [];
  for (const action of actions) {
    if (action.kind !== "sell_security" && action.kind !== "sell_crypto") continue;
    const located = locateLot(holdings, action.sourceId);
    if (!located) {
      unverified.push(action.sourceId);
      continue;
    }
    const { holding, lot } = located;
    let key: string;
    try {
      key = instrumentKeyForHolding(holding);
    } catch {
      unverified.push(holding.id);
      continue;
    }
    if (holding.unitPriceCents <= 0 || action.amountCents <= 0) {
      unverified.push(holding.id);
      continue;
    }
    const quantity = tightestQuantityForProceeds(
      holding.unitPriceCents,
      action.amountCents,
      lot.quantity,
    );
    const proceeds = proceedsForQuantity(parseQuantity(quantity), holding.unitPriceCents);
    if (quantity === "0" || proceeds !== action.amountCents) {
      unverified.push(holding.id);
      continue;
    }
    legs.push({
      holdingId: holding.id,
      instrumentKey: key,
      lotId: lot.id,
      unitsToSell: quantity,
    });
  }
  return { legs, unverifiedHoldingIds: unverified };
}

/**
 * Smallest quantity inside the lot whose rounded proceeds equal `amountCents`.
 *
 * @param unitPriceCents - Fiat cents for one whole unit.
 * @param amountCents - Action proceeds that the quantity must explain.
 * @param maxQuantity - Decimal quantity still in the lot.
 * @returns A quantity string. `"0"` when the lot cannot explain the proceeds.
 * Side effects: none.
 */
function tightestQuantityForProceeds(
  unitPriceCents: number,
  amountCents: number,
  maxQuantity: string,
): string {
  const loose = quantityForProceeds(unitPriceCents, amountCents, maxQuantity);
  let high: bigint;
  try {
    high = parseQuantity(loose);
  } catch {
    return "0";
  }
  const proceeds = proceedsForQuantity(high, unitPriceCents);
  if (high <= 0n || proceeds !== amountCents) return loose;
  let low = 0n;
  while (low < high) {
    const mid = (low + high) / 2n;
    if (proceedsForQuantity(mid, unitPriceCents) < proceeds) {
      low = mid + 1n;
    } else {
      high = mid;
    }
  }
  return formatQuantity(low);
}

function restrictHolding(
  holding: Holding,
  policies: readonly AssetPolicy[],
  unresolved: Set<string>,
  markAmbiguous: () => void,
): HoldingSaleRestriction {
  let key = `US_EQUITY:UNKNOWN`;
  let keyOk = true;
  try {
    key = instrumentKeyForHolding(holding);
  } catch {
    keyOk = false;
    markAmbiguous();
  }
  const matched = policies.filter((policy) => policyMatches(policy, holding, key));
  for (const policy of policies) {
    if (policy.instrumentKey === key && policy.instrumentKind !== holding.assetKind) {
      markAmbiguous();
      unresolved.add(policy.instrumentKey);
    }
    if (
      policy.scope === "holding" &&
      policy.holdingId === holding.id &&
      policy.instrumentKey !== key
    ) {
      markAmbiguous();
    }
  }
  const units = unencumberedTicks(holding);
  const base: HoldingSaleRestriction = {
    holdingId: holding.id,
    accountId: holding.accountId,
    instrumentKey: keyOk ? key : "US_EQUITY:UNKNOWN",
    instrumentKind: holding.assetKind,
    rule: "none",
    minUnitsHeld: null,
    unitsHeld: units === null ? null : formatQuantity(units),
    maxUnitsSellable: units === null ? null : formatQuantity(units),
    groupId: `holding:${holding.id}`,
    groupMaxUnitsSellable: units === null ? null : formatQuantity(units),
    avoidSelling: false,
    approvalRequired: false,
    excludeFromNewCollateral: false,
    alreadyPledged: holding.collateralPledged,
    policyIds: [],
    reasonCodes: [],
  };
  if (!keyOk || matched.length === 0) {
    if (!keyOk) base.reasonCodes = ["POLICY_AMBIGUOUS_ASSET"];
    return base;
  }

  const ranked = [...matched].sort(
    (left, right) =>
      RULE_RANK[right.rule] - RULE_RANK[left.rule] || left.id.localeCompare(right.id),
  );
  const winner = ranked[0];
  if (!winner) return base;
  const never = ranked.some((policy) => policy.rule === "never_sell");
  const mins = ranked.filter((policy) => policy.rule === "min_units_held");
  const avoid = ranked.some((policy) => policy.rule === "avoid_selling");
  const approval = ranked.some((policy) => policy.rule === "approval_required");
  const exclude = ranked.some((policy) => policy.collateralDisposition === "exclude") || never;
  let minTicks: bigint | null = null;
  let minUnverified = false;
  if (!never && mins.length > 0) {
    for (const policy of mins) {
      if (!policy.minUnitsHeld) {
        minUnverified = true;
        break;
      }
      try {
        const ticks = parseQuantity(policy.minUnitsHeld);
        if (minTicks === null || ticks > minTicks) minTicks = ticks;
      } catch {
        minUnverified = true;
        break;
      }
    }
  }
  if (minUnverified || units === null) {
    return {
      ...base,
      rule: never
        ? "never_sell"
        : minUnverified || mins.length > 0
          ? "min_units_held"
          : winner.rule,
      minUnitsHeld: null,
      maxUnitsSellable: null,
      groupMaxUnitsSellable: null,
      groupId: groupFor(ranked, key, holding.id),
      avoidSelling: false,
      approvalRequired: false,
      excludeFromNewCollateral: exclude,
      policyIds: ranked.map((policy) => policy.id),
      reasonCodes: [never ? "POLICY_ASSET_PROTECTED" : "POLICY_MIN_HOLDING"],
    };
  }
  const groupId = groupFor(ranked, key, holding.id);
  const rule: HoldingSaleRestriction["rule"] = never
    ? "never_sell"
    : minTicks !== null
      ? "min_units_held"
      : approval
        ? "approval_required"
        : avoid
          ? "avoid_selling"
          : winner.rule;
  return {
    ...base,
    rule,
    minUnitsHeld: minTicks === null ? null : formatQuantity(minTicks),
    groupId,
    avoidSelling: !never && avoid,
    approvalRequired: !never && approval,
    excludeFromNewCollateral: exclude,
    policyIds: ranked.map((policy) => policy.id),
    reasonCodes: reasonCodesFor(rule, !never && avoid, !never && approval),
  };
}

function applyGroupCap(group: HoldingSaleRestriction[]): void {
  const lead = group[0];
  if (!lead) return;
  if (
    group.some(
      (row) => row.unitsHeld === null || row.reasonCodes.includes("POLICY_AMBIGUOUS_ASSET"),
    )
  ) {
    for (const row of group) {
      if (row.policyIds.length === 0 && row.rule === "none") continue;
      row.maxUnitsSellable = null;
      row.groupMaxUnitsSellable = null;
    }
    return;
  }
  let held = 0n;
  for (const row of group) {
    held += parseQuantity(row.unitsHeld ?? "0");
  }
  const blocked = group.some((row) => row.rule === "never_sell");
  let min = 0n;
  for (const row of group) {
    if (row.minUnitsHeld) {
      const ticks = parseQuantity(row.minUnitsHeld);
      if (ticks > min) min = ticks;
    }
  }
  const cap = blocked ? 0n : held > min ? held - min : 0n;
  const text = formatQuantity(cap);
  for (const row of group) {
    row.groupMaxUnitsSellable = text;
    if (blocked || row.rule === "never_sell") {
      row.maxUnitsSellable = "0";
      row.rule = "never_sell";
    } else if (group.length === 1) {
      row.maxUnitsSellable = text;
    } else {
      const own = parseQuantity(row.unitsHeld ?? "0");
      row.maxUnitsSellable = formatQuantity(own < cap ? own : cap);
    }
  }
}

function groupFor(
  policies: readonly AssetPolicy[],
  instrumentKey: string,
  holdingId: string,
): string {
  const global = policies.find((policy) => policy.scope === "all_accounts");
  if (global) return `all:${instrumentKey}`;
  const account = policies.find((policy) => policy.scope === "account" && policy.accountId);
  if (account?.accountId) return `account:${account.accountId}:${instrumentKey}`;
  return `holding:${holdingId}`;
}

function policyMatches(policy: AssetPolicy, holding: Holding, key: string): boolean {
  if (policy.instrumentKind !== holding.assetKind) return false;
  if (policy.instrumentKey !== key) return false;
  if (policy.scope === "all_accounts") return true;
  if (policy.scope === "account") return policy.accountId === holding.accountId;
  return policy.holdingId === holding.id;
}

function unencumberedTicks(holding: Holding): bigint | null {
  if (holding.collateralPledged) return 0n;
  try {
    const stated = parseQuantity(holding.units);
    if (holding.lots.length === 0) return stated;
    let lots = 0n;
    for (const lot of holding.lots) lots += parseQuantity(lot.quantity);
    if (lots !== stated) return null;
    return stated;
  } catch {
    return null;
  }
}

function parseCap(value: string | null): bigint | null {
  if (value === null) return null;
  try {
    return parseQuantity(value);
  } catch {
    return null;
  }
}

function reasonCodesFor(
  rule: HoldingSaleRestriction["rule"],
  avoid: boolean,
  approval: boolean,
): string[] {
  const codes: string[] = [];
  if (rule === "never_sell") codes.push("POLICY_ASSET_PROTECTED");
  if (rule === "min_units_held") codes.push("POLICY_MIN_HOLDING");
  if (approval) codes.push("POLICY_CONFIRMATION_REQUIRED");
  if (avoid) codes.push("POLICY_AVOID_SELLING");
  return codes;
}

function locateLot(holdings: readonly Holding[], lotId: string) {
  for (const holding of holdings) {
    const lot = holding.lots.find((row) => row.id === lotId);
    if (lot) return { holding, lot };
  }
  return null;
}

/** Re-export so callers can build keys without a second import path. */
export { canonicalInstrumentKey };
