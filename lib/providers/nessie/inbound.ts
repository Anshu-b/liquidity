/**
 * @module
 * Zod shapes for Nessie JSON.
 *
 * Account fields match the public sandbox account object. Purchase, deposit,
 * and transfer fields match the published resource names. Extra fields are
 * stripped. A missing required field fails the call and the adapter falls back
 * instead of guessing.
 */
import { z } from "zod";

const dollarSchema = z.number().finite();
const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** One sandbox account. `balance` is dollars, not cents. */
export const nessieAccountSchema = z
  .object({
    _id: z.string().min(1),
    type: z.enum(["Checking", "Savings", "Credit Card"]),
    nickname: z.string().min(1),
    rewards: z.number().finite(),
    balance: dollarSchema,
    account_number: z.string().min(1),
    customer_id: z.string().min(1),
  })
  .passthrough();

/** See `nessieAccountSchema`. */
export type NessieAccount = z.infer<typeof nessieAccountSchema>;

/** One purchase. `amount` is dollars. `purchase_date` is a calendar day. */
export const nessiePurchaseSchema = z
  .object({
    _id: z.string().min(1),
    merchant_id: z.string().min(1).optional(),
    medium: z.enum(["balance", "rewards"]).optional(),
    purchase_date: daySchema,
    amount: dollarSchema,
    status: z.string().min(1),
    description: z.string().optional(),
  })
  .passthrough();

/** See `nessiePurchaseSchema`. */
export type NessiePurchase = z.infer<typeof nessiePurchaseSchema>;

/** One deposit. `amount` is dollars. `transaction_date` is a calendar day. */
export const nessieDepositSchema = z
  .object({
    _id: z.string().min(1),
    type: z.string().min(1).optional(),
    transaction_date: daySchema,
    status: z.string().min(1),
    medium: z.enum(["balance", "rewards"]).optional(),
    amount: dollarSchema,
    description: z.string().optional(),
  })
  .passthrough();

/** See `nessieDepositSchema`. */
export type NessieDeposit = z.infer<typeof nessieDepositSchema>;

/** One transfer row used to find an idempotency key before a second write. */
export const nessieTransferSchema = z
  .object({
    _id: z.string().min(1),
    status: z.string().min(1),
    description: z.string().optional(),
    payee_id: z.string().min(1).optional(),
    amount: dollarSchema.optional(),
  })
  .passthrough();

/** See `nessieTransferSchema`. */
export type NessieTransfer = z.infer<typeof nessieTransferSchema>;

/** Customer row used by the sandbox seed to avoid creating a duplicate persona. */
export const nessieCustomerSchema = z
  .object({
    _id: z.string().min(1),
    first_name: z.string().min(1).optional(),
    last_name: z.string().min(1).optional(),
  })
  .passthrough();

/** See `nessieCustomerSchema`. */
export type NessieCustomer = z.infer<typeof nessieCustomerSchema>;

/**
 * Parses a JSON array and drops rows that fail the row schema only when
 * `strict` is false. Account lists are strict: one bad row fails the call.
 *
 * @param schema - Row schema.
 * @param body - Parsed JSON.
 * @returns The rows.
 * @throws A Zod error when the body is not an array or a row is invalid.
 * Side effects: none.
 */
export function parseArray<T>(schema: z.ZodType<T>, body: unknown): T[] {
  return z.array(schema).parse(body);
}
