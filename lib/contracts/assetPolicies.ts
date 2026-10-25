/**
 * @module
 * Portfolio guardrail contracts.
 *
 * An `AssetPolicy` is a session-scoped restriction a person confirmed.
 * An `AssetPolicyDraft` is not a restriction. Chat and the manual editor may
 * create a draft. Only `POST /api/policies` with that draft id persists a policy.
 * Money is not stored here. Quantities are decimal strings. Instrument keys are
 * canonical (`US_EQUITY:NVDA`, `CRYPTO:BTC/USD`), never a bare ticker.
 */
import { z } from "zod";
import { isoDateTimeSchema } from "@/lib/contracts/dates";
import { holdingKindSchema } from "@/lib/contracts/enums";
import { decimalQuantitySchema, idSchema } from "@/lib/contracts/common";

/** How a confirmed policy treats sales of one instrument. */
export const ASSET_RULES = [
  "never_sell",
  "avoid_selling",
  "approval_required",
  "min_units_held",
] as const;
export const assetRuleSchema = z.enum(ASSET_RULES);
/** See `ASSET_RULES`. */
export type AssetRule = z.infer<typeof assetRuleSchema>;

/** Where a policy applies. `all_accounts` matches every holding of the instrument. */
export const POLICY_SCOPES = ["all_accounts", "account", "holding"] as const;
export const policyScopeSchema = z.enum(POLICY_SCOPES);
/** See `POLICY_SCOPES`. */
export type PolicyScope = z.infer<typeof policyScopeSchema>;

/**
 * Instrument kinds a guardrail can name.
 * This is the holding-kind set. Cash accounts are not instruments.
 */
export const ASSET_INSTRUMENT_KINDS = ["stock", "etf", "bond", "crypto"] as const;
export const assetInstrumentKindSchema = z.enum(ASSET_INSTRUMENT_KINDS);
/** See `ASSET_INSTRUMENT_KINDS`. */
export type AssetInstrumentKind = z.infer<typeof assetInstrumentKindSchema>;

/**
 * What a protected holding may do as new collateral.
 * `exclude` keeps it out of new collateral proposals.
 * `separate_approval_required` still requires its own confirmation.
 */
export const COLLATERAL_DISPOSITIONS = ["exclude", "separate_approval_required"] as const;
export const collateralDispositionSchema = z.enum(COLLATERAL_DISPOSITIONS);
/** See `COLLATERAL_DISPOSITIONS`. */
export type CollateralDisposition = z.infer<typeof collateralDispositionSchema>;

/**
 * Canonical instrument key.
 * Equities and ETFs use `US_EQUITY:`. Bonds use `US_BOND:` so they do not match
 * an equity with the same letters. Crypto uses a pair, `CRYPTO:BTC/USD`.
 */
export const instrumentKeySchema = z
  .string()
  .regex(
    /^(US_EQUITY|US_BOND|CRYPTO):[A-Z0-9][A-Z0-9./-]{0,40}$/,
    "instrumentKey must look like US_EQUITY:NVDA or CRYPTO:BTC/USD",
  );

/** See `instrumentKeySchema`. */
export type InstrumentKey = z.infer<typeof instrumentKeySchema>;

/**
 * Builds the canonical instrument key for a holding kind and symbol.
 * Symbols are trimmed and uppercased. A crypto symbol without `/` becomes
 * `SYMBOL/USD`. `BTC` and `BTC/USD` therefore share `CRYPTO:BTC/USD`.
 * A stock `NVDA` is `US_EQUITY:NVDA` and does not match that crypto key.
 *
 * @param kind - Holding kind. Bonds are not equities.
 * @param symbol - Ticker or pair from the holding. Not a free-text company name.
 * @returns The canonical key.
 * @throws If `symbol` is empty or whitespace.
 * Side effects: none.
 */
export function canonicalInstrumentKey(kind: AssetInstrumentKind, symbol: string): string {
  const ticker = symbol.trim().toUpperCase();
  if (ticker.length === 0) {
    throw new Error("Instrument symbol is empty.");
  }
  if (kind === "crypto") {
    const pair = ticker.includes("/") ? ticker : `${ticker}/USD`;
    return `CRYPTO:${pair}`;
  }
  if (kind === "bond") return `US_BOND:${ticker}`;
  return `US_EQUITY:${ticker}`;
}

/**
 * Canonical key for a holding row.
 *
 * @param holding - Row with an asset kind and a symbol.
 * @returns The key from `canonicalInstrumentKey`.
 * @throws If the symbol is empty.
 * Side effects: none.
 */
export function instrumentKeyForHolding(holding: {
  assetKind: z.infer<typeof holdingKindSchema>;
  symbol: string;
}): string {
  return canonicalInstrumentKey(holding.assetKind, holding.symbol);
}

const proposalShape = {
  scope: policyScopeSchema,
  accountId: idSchema.optional(),
  holdingId: idSchema.optional(),
  instrumentKey: instrumentKeySchema,
  instrumentKind: assetInstrumentKindSchema,
  rule: assetRuleSchema,
  minUnitsHeld: decimalQuantitySchema.optional(),
  collateralDisposition: collateralDispositionSchema,
  enabled: z.boolean(),
};

/**
 * Fields a draft may propose. Session, id, timestamps, and `createdBy` are
 * server-owned and are not accepted from the browser or from a model.
 */
export const assetPolicyProposalSchema = z
  .object(proposalShape)
  .strict()
  .superRefine(refineProposal);

/** See `assetPolicyProposalSchema`. */
export type AssetPolicyProposal = z.infer<typeof assetPolicyProposalSchema>;

/**
 * A confirmed restriction. `createdBy` is always `user`.
 * `version` starts at 1 and increments on each accepted edit.
 * `deletedAt` is set by a soft delete. The row stays for the audit trail.
 */
export const assetPolicySchema = z
  .object({
    ...proposalShape,
    id: idSchema,
    sessionId: idSchema,
    createdBy: z.literal("user"),
    confirmedAt: isoDateTimeSchema,
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
    version: z.number().int().positive(),
    sourceDraftId: idSchema.optional(),
    deletedAt: isoDateTimeSchema.optional(),
  })
  .strict()
  .superRefine(refineProposal);

/** See `assetPolicySchema`. */
export type AssetPolicy = z.infer<typeof assetPolicySchema>;

/** What the person asked the draft to do. Disable still needs confirmation. */
export const POLICY_DRAFT_INTENTS = ["create", "update", "disable"] as const;
export const policyDraftIntentSchema = z.enum(POLICY_DRAFT_INTENTS);
/** See `POLICY_DRAFT_INTENTS`. */
export type PolicyDraftIntent = z.infer<typeof policyDraftIntentSchema>;

export const POLICY_DRAFT_STATUSES = [
  "awaiting_confirmation",
  "confirmed",
  "discarded",
  "expired",
] as const;
export const policyDraftStatusSchema = z.enum(POLICY_DRAFT_STATUSES);
/** See `POLICY_DRAFT_STATUSES`. */
export type PolicyDraftStatus = z.infer<typeof policyDraftStatusSchema>;

/**
 * A short-lived proposal. Saving it is a separate confirmed request.
 * `sessionId` is server-derived. `exactUserText` is the sentence the person
 * typed or the button label. It is not a policy by itself.
 */
export const assetPolicyDraftSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    intent: policyDraftIntentSchema,
    proposedPolicy: assetPolicyProposalSchema,
    matchedHoldingIds: z.array(idSchema),
    exactUserText: z.string().min(1).max(4_000),
    status: policyDraftStatusSchema,
    basedOnSnapshotVersion: z.number().int().nonnegative(),
    expiresAt: isoDateTimeSchema,
    targetPolicyId: idSchema.optional(),
  })
  .strict();

/** See `assetPolicyDraftSchema`. */
export type AssetPolicyDraft = z.infer<typeof assetPolicyDraftSchema>;

/**
 * One holding after overlapping policies are merged.
 * Quantities are decimal strings. `null` means the units could not be verified
 * and the holding must not be sold. A2 consumes this object as `restrictions`.
 */
export const holdingSaleRestrictionSchema = z
  .object({
    holdingId: idSchema,
    accountId: idSchema,
    instrumentKey: instrumentKeySchema,
    instrumentKind: assetInstrumentKindSchema,
    /**
     * Winning rule. `none` means no enabled policy matched.
     * `never_sell` outranks `min_units_held`, which outranks `approval_required`,
     * which outranks `avoid_selling`.
     */
    rule: z.enum([...ASSET_RULES, "none"]),
    /** Strictest floor when `rule` is `min_units_held`. Otherwise null. */
    minUnitsHeld: z.string().nullable(),
    /** Units currently unencumbered. Null when the quantity could not be checked. */
    unitsHeld: z.string().nullable(),
    /**
     * Units this holding may sell. `0` when the sale is blocked.
     * Null when units are unverified or the instrument is ambiguous.
     */
    maxUnitsSellable: z.string().nullable(),
    /** Holdings that share one floor. A lone holding is its own group. */
    groupId: z.string().min(1),
    /**
     * Units the whole group may sell, shared across holdings.
     * Null when the group cannot be verified. Callers must not sell it.
     */
    groupMaxUnitsSellable: z.string().nullable(),
    avoidSelling: z.boolean(),
    approvalRequired: z.boolean(),
    /** True when new collateral proposals must leave this holding out. */
    excludeFromNewCollateral: z.boolean(),
    /** True when the holding is already pledged. A lender may still liquidate it. */
    alreadyPledged: z.boolean(),
    policyIds: z.array(idSchema),
    reasonCodes: z.array(z.string().min(1)),
  })
  .strict();

/** See `holdingSaleRestrictionSchema`. */
export type HoldingSaleRestriction = z.infer<typeof holdingSaleRestrictionSchema>;

/**
 * Plain restriction view for one snapshot.
 * `failed_closed` means at least one enabled policy could not be applied safely.
 * Holdings with a null cap stay unsellable. Other holdings keep their own caps.
 */
export const effectiveAssetRestrictionsSchema = z
  .object({
    status: z.enum(["ok", "failed_closed"]),
    /** Set when a match was ambiguous. Otherwise null. */
    failureCode: z.enum(["POLICY_AMBIGUOUS_ASSET"]).nullable(),
    /** Instrument keys whose enabled policies matched nothing or disagreed on kind. */
    unresolvedInstrumentKeys: z.array(instrumentKeySchema),
    holdings: z.array(holdingSaleRestrictionSchema),
  })
  .strict();

/** See `effectiveAssetRestrictionsSchema`. */
export type EffectiveAssetRestrictions = z.infer<typeof effectiveAssetRestrictionsSchema>;

const snapshotVersionField = z.number().int().nonnegative();
const requestIdField = z.string().min(8).max(200);

/** `POST /api/policies/drafts`. Does not save a policy. */
export const createAssetPolicyDraftRequestSchema = z
  .object({
    expectedSnapshotVersion: snapshotVersionField,
    intent: policyDraftIntentSchema,
    exactUserText: z.string().min(1).max(4_000),
    scope: policyScopeSchema.optional(),
    accountId: idSchema.optional(),
    holdingId: idSchema.optional(),
    instrumentKey: instrumentKeySchema.optional(),
    symbol: z.string().min(1).max(32).optional(),
    instrumentKind: assetInstrumentKindSchema.optional(),
    rule: assetRuleSchema.optional(),
    minUnitsHeld: decimalQuantitySchema.optional(),
    collateralDisposition: collateralDispositionSchema.optional(),
    policyId: idSchema.optional(),
  })
  .strict();

/** See `createAssetPolicyDraftRequestSchema`. */
export type CreateAssetPolicyDraftRequest = z.infer<typeof createAssetPolicyDraftRequestSchema>;

/** Draft returned to the browser. The policy is not saved yet. */
export const assetPolicyDraftResponseSchema = z
  .object({
    draftId: idSchema,
    proposedPolicy: assetPolicyProposalSchema,
    matchedHoldingIds: z.array(idSchema),
    expiresAt: isoDateTimeSchema,
    exactUserText: z.string().min(1),
  })
  .strict();

/** See `assetPolicyDraftResponseSchema`. */
export type AssetPolicyDraftResponse = z.infer<typeof assetPolicyDraftResponseSchema>;

/** `POST /api/policies`. Confirms one draft. */
export const confirmAssetPolicyRequestSchema = z
  .object({
    draftId: idSchema,
    expectedSnapshotVersion: snapshotVersionField,
  })
  .strict();

/** See `confirmAssetPolicyRequestSchema`. */
export type ConfirmAssetPolicyRequest = z.infer<typeof confirmAssetPolicyRequestSchema>;

/** Success body for confirm, patch, and delete. */
export const assetPolicyMutationResponseSchema = z
  .object({
    policy: assetPolicySchema,
    snapshotVersion: snapshotVersionField,
    invalidatedPlanIds: z.array(idSchema),
    auditEventId: idSchema,
    idempotentReplay: z.boolean(),
    requestId: requestIdField,
  })
  .strict();

/** See `assetPolicyMutationResponseSchema`. */
export type AssetPolicyMutationResponse = z.infer<typeof assetPolicyMutationResponseSchema>;

/** `GET /api/policies`. */
export const listAssetPoliciesResponseSchema = z
  .object({
    policies: z.array(assetPolicySchema),
    effectiveRestrictions: effectiveAssetRestrictionsSchema,
    snapshotVersion: snapshotVersionField,
    requestId: requestIdField,
  })
  .strict();

/** See `listAssetPoliciesResponseSchema`. */
export type ListAssetPoliciesResponse = z.infer<typeof listAssetPoliciesResponseSchema>;

/** `PATCH /api/policies/:policyId`. A less restrictive change requires `confirmRelaxation`. */
export const patchAssetPolicyRequestSchema = z
  .object({
    updates: z
      .object({
        enabled: z.boolean().optional(),
        rule: assetRuleSchema.optional(),
        minUnitsHeld: decimalQuantitySchema.nullable().optional(),
        collateralDisposition: collateralDispositionSchema.optional(),
      })
      .strict(),
    expectedSnapshotVersion: snapshotVersionField,
    confirmRelaxation: z.boolean(),
  })
  .strict();

/** See `patchAssetPolicyRequestSchema`. */
export type PatchAssetPolicyRequest = z.infer<typeof patchAssetPolicyRequestSchema>;

/** `DELETE /api/policies/:policyId`. Soft-disables the row. */
export const deleteAssetPolicyRequestSchema = z
  .object({
    expectedSnapshotVersion: snapshotVersionField,
    confirmRemoval: z.literal(true),
  })
  .strict();

/** See `deleteAssetPolicyRequestSchema`. */
export type DeleteAssetPolicyRequest = z.infer<typeof deleteAssetPolicyRequestSchema>;

/**
 * Checks scope and minimum-unit invariants on a proposal or a stored policy.
 *
 * @param value - Object with the proposal fields.
 * @param ctx - Zod refinement context.
 * Side effects: none beyond adding issues.
 */
function refineProposal(
  value: {
    scope: PolicyScope;
    accountId?: string;
    holdingId?: string;
    rule: AssetRule;
    minUnitsHeld?: string;
  },
  ctx: z.RefinementCtx,
): void {
  if (value.scope === "account" && value.accountId === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["accountId"],
      message: "account scope requires accountId",
    });
  }
  if (value.scope === "holding" && value.holdingId === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["holdingId"],
      message: "holding scope requires holdingId",
    });
  }
  if (
    value.scope === "all_accounts" &&
    (value.accountId !== undefined || value.holdingId !== undefined)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["scope"],
      message: "all_accounts scope does not take accountId or holdingId",
    });
  }
  if (value.scope === "account" && value.holdingId !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["holdingId"],
      message: "account scope does not take holdingId",
    });
  }
  if (value.rule === "min_units_held" && value.minUnitsHeld === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["minUnitsHeld"],
      message: "min_units_held requires minUnitsHeld",
    });
  }
  if (value.rule !== "min_units_held" && value.minUnitsHeld !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["minUnitsHeld"],
      message: "minUnitsHeld is only valid for min_units_held",
    });
  }
  if (value.minUnitsHeld !== undefined && /^0+(?:\.0+)?$/.test(value.minUnitsHeld)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["minUnitsHeld"],
      message: "minUnitsHeld must be greater than zero",
    });
  }
}
