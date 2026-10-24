/**
 * @module
 * Ledger transactions.
 *
 * Sign convention, applied per leg:
 * - Asset accounts: positive `amountCents` increases the asset.
 * - Liability accounts: positive `amountCents` increases the amount owed.
 *
 * A checking-to-savings transfer is two asset legs that sum to zero.
 * A credit-card payment is a negative checking leg and a negative card leg
 * (cash down, debt down). It is not an expense. The purchase that created the
 * card balance is the consumption event.
 *
 * Same-calendar-day ordering is `eventPriority` ascending, then `id` ascending.
 */
import { z } from "zod";
import { isoDateSchema } from "@/lib/contracts/dates";
import { transactionKindSchema } from "@/lib/contracts/enums";
import { centsSchema } from "@/lib/contracts/money";
import { idSchema, provenanceSchema } from "@/lib/contracts/common";

/**
 * One side of a transaction.
 * `amountCents` follows the sign convention in the module comment.
 */
export const ledgerLegSchema = z
  .object({
    id: idSchema,
    accountId: idSchema,
    amountCents: centsSchema,
    memo: z.string().min(1),
  })
  .strict();

/** See `ledgerLegSchema`. */
export type LedgerLeg = z.infer<typeof ledgerLegSchema>;

/**
 * A booked movement between accounts.
 * `bookedOn` is the scenario date the event takes effect in a projection.
 * `postedOn` is when it settled, if that is a different date.
 * Opening balances live on the accounts as of `asOfDate`. A fixture may have
 * an empty `transactions` array; that does not mean the balances are zero.
 */
export const transactionSchema = z
  .object({
    id: idSchema,
    personaId: idSchema,
    bookedOn: isoDateSchema,
    postedOn: isoDateSchema.optional(),
    /** Lower numbers are applied first when `bookedOn` ties. */
    eventPriority: z.number().int().nonnegative(),
    description: z.string().min(1),
    kind: transactionKindSchema,
    legs: z.array(ledgerLegSchema).min(1),
    observation: provenanceSchema,
  })
  .strict()
  .superRefine((transaction, context) => {
    if (transaction.kind !== "transfer") {
      return;
    }
    const sum = transaction.legs.reduce((total, leg) => total + leg.amountCents, 0);
    if (sum !== 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "transfer legs must sum to zero cents so the movement is not also counted as income or spending",
        path: ["legs"],
      });
    }
    if (transaction.legs.length < 2) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "a transfer needs two matched legs",
        path: ["legs"],
      });
    }
  });

/** See `transactionSchema`. */
export type Transaction = z.infer<typeof transactionSchema>;
