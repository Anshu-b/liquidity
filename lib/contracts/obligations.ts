/**
 * @module
 * Obligations, expected inflows, and the reserve policy.
 *
 * An obligation is cash that must leave by a scenario date.
 * An inflow is cash that might arrive. `verified: false` means the protected
 * forecast lane must not treat it as collected.
 */
import { z } from "zod";
import { isoDateSchema } from "@/lib/contracts/dates";
import { obligationKindSchema, obligationStatusSchema } from "@/lib/contracts/enums";
import { centsSchema } from "@/lib/contracts/money";
import { idSchema } from "@/lib/contracts/common";

/**
 * A payment the persona has to make.
 * For `credit_card_statement`, `amountCents` is the statement balance to pay,
 * not the card's current balance. `minimumPaymentCents` is the minimum due and
 * must not be presented as a full payoff.
 */
export const obligationSchema = z
  .object({
    id: idSchema,
    type: obligationKindSchema,
    title: z.string().min(1),
    amountCents: centsSchema,
    dueDate: isoDateSchema,
    status: obligationStatusSchema,
    /** True when the bill itself is known, independent of whether funding cash has arrived. */
    verified: z.boolean(),
    minimumPaymentCents: centsSchema.optional(),
    /** Account the obligation is associated with, when it is a card or loan bill. */
    accountId: idSchema.optional(),
  })
  .strict();

/** See `obligationSchema`. */
export type Obligation = z.infer<typeof obligationSchema>;

/**
 * Cash expected to arrive.
 * Payroll in the Alex seed is `verified: false` until a scenario marks it received.
 * `receivedOn` is set only when the inflow has actually posted in the scenario.
 */
export const inflowSchema = z
  .object({
    id: idSchema,
    title: z.string().min(1),
    amountCents: centsSchema,
    expectedOn: isoDateSchema,
    receivedOn: isoDateSchema.optional(),
    verified: z.boolean(),
  })
  .strict();

/** See `inflowSchema`. */
export type Inflow = z.infer<typeof inflowSchema>;

/**
 * Reserve and permission policy for one persona.
 * Floors are minimum balances that must remain, in cents, not target savings goals.
 * `paymentBufferDays` is the number of business days before a due date that a
 * payment should be funded. Alex uses 2, which pulls the November 2 rent funding
 * need forward to October 29.
 * `allowBorrowing` permits already-approved facilities only. It does not permit
 * hypothetical HELOC or SBLOC rows to satisfy a due date.
 * `notifyThresholdCents` of 0 means the seed does not suppress any notification.
 * The plan names this field and does not give a dollar threshold.
 */
export const policySchema = z
  .object({
    checkingFloorCents: centsSchema,
    savingsFloorCents: centsSchema,
    requireApprovalForEveryTransfer: z.boolean(),
    allowSales: z.boolean(),
    allowBorrowing: z.boolean(),
    protectRetirementAccounts: z.boolean(),
    paymentBufferDays: z.number().int().nonnegative(),
    notifyThresholdCents: centsSchema,
  })
  .strict();

/** See `policySchema`. */
export type Policy = z.infer<typeof policySchema>;
