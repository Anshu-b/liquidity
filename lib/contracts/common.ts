/**
 * @module
 * Identifiers, provenance, and unitless ratios shared by every entity.
 */
import { z } from "zod";
import { dataOriginSchema, verificationSchema } from "@/lib/contracts/enums";

/**
 * Stable identifier. Fixture ids are semantic (`alex-checking`). Convex document
 * ids are a separate system field and must not replace this value.
 * The first character is alphanumeric so ids stay easy to read in audit logs.
 */
export const idSchema = z
  .string()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/,
    "id must be 1–81 characters of letters, digits, _ or -",
  );

/** A non-negative decimal quantity stored as a string so crypto units are not binary floats. */
export const decimalQuantitySchema = z
  .string()
  .regex(/^(0|[1-9]\d*)(\.\d+)?$/, "quantity must be a non-negative decimal string");

/**
 * A unitless fraction from 0 through 1.
 * `0.25` is 25%. This is not an interest rate; interest rates use `AnnualRate`.
 * Loan-to-value covenants and market-drop stresses use this schema.
 */
export const unitRatioSchema = z.number().finite().gte(0).lte(1);

/**
 * Provenance stamped on every observed or authored financial field.
 * A missing provenance object is invalid. Callers must not backfill `nessie_sandbox`
 * or `public_market_data` for a number that was typed into a fixture.
 */
export const provenanceSchema = z
  .object({
    origin: dataOriginSchema,
    /** ISO-8601 timestamp with an offset. This is when the value was observed or authored. */
    observedAt: z.string().datetime({ offset: true }),
    verification: verificationSchema,
    /**
     * The provider's own reference for this observation.
     * Present only for a real provider response. Never an API key or a raw payload.
     */
    providerReference: z.string().min(1).optional(),
  })
  .strict();

/** See `provenanceSchema`. */
export type Provenance = z.infer<typeof provenanceSchema>;

/** A ratio in `0..1`. See `unitRatioSchema`. */
export type UnitRatio = z.infer<typeof unitRatioSchema>;
