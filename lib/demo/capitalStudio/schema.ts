/**
 * @module
 * Request body for `POST /api/capital-studio`.
 *
 * The route only accepts these knobs. It always prices the committed Jordan
 * seed. It does not accept balances, costs, or a persona id.
 */
import { z } from "zod";

/** Symbols the studio may lock. Matches Jordan's scenario holdings. */
const symbolSchema = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .regex(/^[A-Za-z0-9./-]+$/, "A protected symbol must be a ticker, not a sentence.")
  .transform((value) => value.toUpperCase());

/**
 * Options for one read-only recompute.
 * `marketShockPct` of `-25` is the 25% sale-price haircut. `0` leaves marks alone.
 */
export const capitalStudioRequestSchema = z
  .object({
    requestId: z.string().min(1).max(80).optional(),
    protectedSymbols: z.array(symbolSchema).max(4).optional(),
    marketShockPct: z.union([z.literal(0), z.literal(-25)]).optional(),
    /** When true, the engine ranks again with borrowing disallowed. */
    excludeBorrowing: z.boolean().optional(),
  })
  .strict();

/** See `capitalStudioRequestSchema`. */
export type CapitalStudioRequest = z.infer<typeof capitalStudioRequestSchema>;
