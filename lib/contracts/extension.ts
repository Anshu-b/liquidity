/**
 * @module
 * Purchase drafts and read-only purchase-impact payloads for the Chrome extension.
 *
 * Money is integer cents. `siteOrigin` is a scheme and host only. The extension
 * capability is scoped to purchase-impact for one demo workspace. These schemas
 * do not authorize a transfer, a sale, or a checkout.
 */
import { z } from "zod";
import { isoDateSchema } from "@/lib/contracts/dates";
import { demoPersonaIdSchema } from "@/lib/contracts/enums";
import { idSchema } from "@/lib/contracts/common";
import { centsSchema } from "@/lib/contracts/money";
import { dailyForecastSchema } from "@/lib/contracts/funding";

/**
 * Largest purchase the extension may submit, in cents.
 * `$250,000.00` is `25000000`. Larger values are rejected rather than analyzed.
 */
export const MAX_PURCHASE_CENTS = 25_000_000;

/** How a detected amount should be described. `user_entered` is typed, not scraped. */
export const purchaseAmountKindSchema = z.enum([
  "item_price",
  "subtotal",
  "estimated_total",
  "final_total",
  "user_entered",
]);

/** See `purchaseAmountKindSchema`. */
export type PurchaseAmountKind = z.infer<typeof purchaseAmountKindSchema>;

/** Where the amount came from. `manual` and `user_selected` are first-class. */
export const extractionMethodSchema = z.enum([
  "json_ld",
  "semantic_dom",
  "user_selected",
  "manual",
]);

/** See `extractionMethodSchema`. */
export type ExtractionMethod = z.infer<typeof extractionMethodSchema>;

/**
 * How sure the extractor is.
 * `high` still requires the person to see the amount before analysis.
 * `needs_confirmation` means the page was ambiguous, an installment, or a list price.
 */
export const extractionConfidenceSchema = z.enum(["high", "medium", "needs_confirmation"]);

/** See `extractionConfidenceSchema`. */
export type ExtractionConfidence = z.infer<typeof extractionConfidenceSchema>;

const requestIdSchema = z.string().min(8).max(200);

/**
 * Visible product or merchant text.
 *
 * @param max - Maximum characters after trim. Titles use 160. Merchants use 80.
 * @returns A Zod string schema. Fails closed on markup, controls, or a 13+ digit run.
 */
function purchaseText(max: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (value) => !/[\u0000-\u001f<>]/.test(value),
      "Text must not contain markup or controls.",
    )
    .refine(
      (value) => !/\d{13,}/.test(value.replace(/[\s-]/g, "")),
      "Text must not contain a long digit run.",
    );
}

/**
 * True when `value` is an origin and nothing else.
 *
 * @param value - Candidate origin. Not a full URL, a query string, or a token.
 * @returns True for `https` origins, and for `http` only on localhost or `127.0.0.1`.
 * Side effects: none. A false result means the caller must drop the URL.
 */
export function isPurchaseOrigin(value: string): boolean {
  if (value.length > 200) return false;
  try {
    const url = new URL(value);
    if (value !== url.origin) return false;
    if (url.username !== "" || url.password !== "") return false;
    if (url.protocol === "https:") return true;
    if (url.protocol !== "http:") return false;
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

/** One line on a reviewed purchase. Prices are unit cents, not line totals. */
export const purchaseLineSchema = z
  .object({
    title: purchaseText(160),
    quantity: z.number().int().positive().max(99),
    unitPriceCents: z.number().int().positive().max(MAX_PURCHASE_CENTS),
  })
  .strict();

/** See `purchaseLineSchema`. */
export type PurchaseLine = z.infer<typeof purchaseLineSchema>;

/**
 * A purchase the person has reviewed.
 * `amountCents` is a positive integer. `currency` is USD only; other currencies
 * are rejected here instead of converted. `siteOrigin` has no path, query, or fragment.
 */
export const purchaseDraftSchema = z
  .object({
    merchant: purchaseText(80),
    siteOrigin: z.string().refine(isPurchaseOrigin, "siteOrigin must be an https origin."),
    title: purchaseText(160).optional(),
    items: z.array(purchaseLineSchema).max(30).optional(),
    amountCents: z.number().int().positive().max(MAX_PURCHASE_CENTS),
    currency: z.literal("USD"),
    amountKind: purchaseAmountKindSchema,
    taxAndShippingIncluded: z.union([z.boolean(), z.literal("unknown")]),
    extractionMethod: extractionMethodSchema,
    confidence: extractionConfidenceSchema,
    intendedPurchaseOn: isoDateSchema,
  })
  .strict();

/** See `purchaseDraftSchema`. */
export type PurchaseDraft = z.infer<typeof purchaseDraftSchema>;

/** Modeled way to pay. Unsupported instruments are not in this enum. */
export const purchasePaymentMethodSchema = z.enum(["checking", "credit_card"]);

/** See `purchasePaymentMethodSchema`. */
export type PurchasePaymentMethod = z.infer<typeof purchasePaymentMethodSchema>;

/** `POST /api/purchase-impact`. Read-only. The workspace is not in this body. */
export const purchaseImpactRequestSchema = z
  .object({
    purchase: purchaseDraftSchema,
    paymentMethod: purchasePaymentMethodSchema.optional(),
  })
  .strict();

/** See `purchaseImpactRequestSchema`. */
export type PurchaseImpactRequest = z.infer<typeof purchaseImpactRequestSchema>;

/** Coarse result under the stated assumptions. Not a promise that a purchase will clear. */
export const purchaseAffordabilitySchema = z.enum([
  "covered",
  "tradeoffs",
  "not_safely_funded",
  "insufficient_data",
]);

/** See `purchaseAffordabilitySchema`. */
export type PurchaseAffordability = z.infer<typeof purchaseAffordabilitySchema>;

/** One assumption the impact result is willing to show. */
export const purchaseAssumptionSchema = z
  .object({
    id: idSchema,
    label: z.string().min(1).max(240),
    verification: z.string().min(1).max(80),
  })
  .strict();

/** See `purchaseAssumptionSchema`. */
export type PurchaseAssumption = z.infer<typeof purchaseAssumptionSchema>;

/** A ranked or rejected funding sketch. Dollars are cents. This is not an order. */
export const purchaseCandidateSummarySchema = z
  .object({
    id: idSchema,
    title: z.string().min(1).max(160),
    feasible: z.boolean(),
    estimatedCostCents: centsSchema.nullable(),
    reasonCode: z.string().min(1).max(80).optional(),
  })
  .strict();

/** See `purchaseCandidateSummarySchema`. */
export type PurchaseCandidateSummary = z.infer<typeof purchaseCandidateSummarySchema>;

/**
 * Read-only comparison of the workspace with and without the reviewed purchase.
 * Forecast arrays use the canonical daily forecast. `incrementalFundingNeededCents`
 * is null when the engine cannot say. Nothing in this object posts a payment.
 */
export const purchaseImpactResultSchema = z
  .object({
    requestId: requestIdSchema,
    workspaceVersion: z.number().int().nonnegative(),
    scenarioHash: z.string().min(8).max(200),
    asOfDate: isoDateSchema,
    purchase: purchaseDraftSchema,
    affordability: purchaseAffordabilitySchema,
    assumptions: z.array(purchaseAssumptionSchema).max(24),
    immediate: z
      .object({
        debitCashDeltaCents: centsSchema.optional(),
        cardAvailableCreditDeltaCents: centsSchema.optional(),
      })
      .strict(),
    paymentTiming: z
      .object({
        nextStatementDueCents: centsSchema.optional(),
        projectedPurchasePayableOn: isoDateSchema.optional(),
        timingConfidence: z.enum(["confirmed", "estimated", "unknown"]),
      })
      .strict(),
    existingObligations: z
      .array(
        z
          .object({
            id: idSchema,
            amountCents: z.number().int().positive().max(MAX_PURCHASE_CENTS),
            dueDate: isoDateSchema,
            title: z.string().min(1).max(160),
          })
          .strict(),
      )
      .max(40),
    incrementalFundingNeededCents: centsSchema.nullable(),
    firstPotentialShortfallOn: isoDateSchema.optional(),
    baselineForecast: z.array(dailyForecastSchema).max(120),
    withPurchaseForecast: z.array(dailyForecastSchema).max(120),
    optimizedForecast: z.array(dailyForecastSchema).max(120).optional(),
    candidateSummaries: z.array(purchaseCandidateSummarySchema).max(8),
    rejectionReasons: z.array(z.string().min(1).max(200)).max(24),
    warningCodes: z.array(z.string().min(1).max(80)).max(24),
    /**
     * Protected-lane safe to spend copied from the evaluator.
     * `beforeCents` is the workspace before this purchase. `afterCents` is the
     * remaining figure after it. Null means verified checking data was missing.
     * A negative `afterCents` is only used for a checking debit that exceeds
     * `beforeCents`: it is the excess, not a cash balance. Card purchases do
     * not use that signed gap. Checking on the purchase date stays unchanged
     * for a card.
     */
    safeToSpend: z
      .object({
        beforeCents: centsSchema.nullable(),
        afterCents: centsSchema.nullable(),
      })
      .strict(),
  })
  .strict();

/** See `purchaseImpactResultSchema`. */
export type PurchaseImpactResult = z.infer<typeof purchaseImpactResultSchema>;

/** The only scope an extension capability may carry. */
export const extensionScopeSchema = z.literal("purchase_impact");

/** See `extensionScopeSchema`. */
export type ExtensionScope = z.infer<typeof extensionScopeSchema>;

/** Success body for `POST /api/extension/pair/start`. The bearer token is not here. */
export const extensionPairStartResponseSchema = z
  .object({
    code: z.string().regex(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/),
    expiresAt: z.string().datetime({ offset: true }),
    personaId: demoPersonaIdSchema,
    requestId: requestIdSchema,
  })
  .strict();

/** See `extensionPairStartResponseSchema`. */
export type ExtensionPairStartResponse = z.infer<typeof extensionPairStartResponseSchema>;

/** `POST /api/extension/pair/complete`. The code is the single-use secret. */
export const extensionPairCompleteRequestSchema = z
  .object({
    code: z.string().trim().min(4).max(32),
  })
  .strict();

/** See `extensionPairCompleteRequestSchema`. */
export type ExtensionPairCompleteRequest = z.infer<typeof extensionPairCompleteRequestSchema>;

/**
 * Success body for `POST /api/extension/pair/complete`.
 * `token` is returned once. Callers store the hash, not this value, on the server.
 */
export const extensionPairCompleteResponseSchema = z
  .object({
    token: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.string().datetime({ offset: true }),
    personaId: demoPersonaIdSchema,
    scope: extensionScopeSchema,
    requestId: requestIdSchema,
  })
  .strict();

/** See `extensionPairCompleteResponseSchema`. */
export type ExtensionPairCompleteResponse = z.infer<typeof extensionPairCompleteResponseSchema>;

/** Success body for `POST /api/extension/disconnect`. */
export const extensionDisconnectResponseSchema = z
  .object({
    revoked: z.boolean(),
    requestId: requestIdSchema,
  })
  .strict();

/** See `extensionDisconnectResponseSchema`. */
export type ExtensionDisconnectResponse = z.infer<typeof extensionDisconnectResponseSchema>;
