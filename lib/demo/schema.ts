/**
 * @module
 * Persona seed schema.
 *
 * A seed is the engine's input. It does not contain the expected funding
 * answers. Those live in `*.expected.json` and are validated separately so the
 * optimizer cannot read its own oracle.
 */
import { z } from "zod";
import {
  financialAccountSchema,
  holdingSchema,
  hypotheticalFacilitySchema,
  inflowSchema,
  isoDateSchema,
  obligationSchema,
  policySchema,
  propertySchema,
  transactionSchema,
} from "@/lib/contracts";
import { CONTRACT_SCHEMA_VERSION } from "@/lib/contracts/version";

/**
 * One fictional persona as stored in `data/demo` or, later, `data/testing`.
 * `id` is `alex` or `jordan` for public demos. Test-only ids use the same shape
 * but must not be accepted by `createSessionRequestSchema`.
 */
export const personaSeedSchema = z
  .object({
    schemaVersion: z.literal(CONTRACT_SCHEMA_VERSION),
    id: z.string().min(1),
    displayName: z.string().min(1),
    scenarioLabel: z.string().min(1),
    asOfDate: isoDateSchema,
    summary: z.string().min(1),
    accounts: z.array(financialAccountSchema),
    holdings: z.array(holdingSchema),
    properties: z.array(propertySchema),
    obligations: z.array(obligationSchema),
    inflows: z.array(inflowSchema),
    policy: policySchema,
    transactions: z.array(transactionSchema),
    hypotheticalFacilities: z.array(hypotheticalFacilitySchema),
  })
  .strict()
  .superRefine((seed, context) => {
    const seen = new Set<string>();
    const claim = (id: string, path: (string | number)[]) => {
      if (seen.has(id)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate id ${id}`,
          path,
        });
        return;
      }
      seen.add(id);
    };

    seed.accounts.forEach((account, index) => {
      claim(account.id, ["accounts", index, "id"]);
      if (account.personaId !== seed.id) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "account.personaId must match the seed id",
          path: ["accounts", index, "personaId"],
        });
      }
    });
    const accountIds = new Set(seed.accounts.map((account) => account.id));
    seed.holdings.forEach((holding, index) => {
      claim(holding.id, ["holdings", index, "id"]);
      holding.lots.forEach((lot, lotIndex) => {
        claim(lot.id, ["holdings", index, "lots", lotIndex, "id"]);
      });
      if (!accountIds.has(holding.accountId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "holding.accountId does not match an account",
          path: ["holdings", index, "accountId"],
        });
      }
    });
    seed.properties.forEach((property, index) => claim(property.id, ["properties", index, "id"]));
    seed.obligations.forEach((obligation, index) => {
      claim(obligation.id, ["obligations", index, "id"]);
      if (obligation.accountId !== undefined && !accountIds.has(obligation.accountId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "obligation.accountId does not match an account",
          path: ["obligations", index, "accountId"],
        });
      }
    });
    seed.inflows.forEach((inflow, index) => claim(inflow.id, ["inflows", index, "id"]));
    seed.transactions.forEach((transaction, index) => {
      claim(transaction.id, ["transactions", index, "id"]);
      if (transaction.personaId !== seed.id) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "transaction.personaId must match the seed id",
          path: ["transactions", index, "personaId"],
        });
      }
      transaction.legs.forEach((leg, legIndex) => {
        claim(leg.id, ["transactions", index, "legs", legIndex, "id"]);
        if (!accountIds.has(leg.accountId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: "ledger leg accountId does not match an account",
            path: ["transactions", index, "legs", legIndex, "accountId"],
          });
        }
      });
    });
    seed.hypotheticalFacilities.forEach((facility, index) => {
      claim(facility.id, ["hypotheticalFacilities", index, "id"]);
    });
    for (const account of seed.accounts) {
      for (const collateralId of account.creditTerms?.collateralAccountIds ?? []) {
        if (!accountIds.has(collateralId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: `collateral account ${collateralId} is not in this seed`,
            path: ["accounts"],
          });
        }
      }
    }
  });

/** A validated fictional persona. Balances are the as-of snapshot, not a sum of `transactions`. */
export type PersonaSeed = z.infer<typeof personaSeedSchema>;
