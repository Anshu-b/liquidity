/**
 * @module
 * Append-only audit events and provider-run records.
 *
 * A denied action still writes an audit event when that write is safe.
 * Audit rows are not deleted to "undo" a mistake. A reversal is a new event.
 * Hashes identify plan or snapshot versions. They are not cryptographic
 * signatures of a bank.
 */
import { z } from "zod";
import { actorSchema, providerNameSchema, providerRunStatusSchema } from "@/lib/contracts/enums";
import { idSchema } from "@/lib/contracts/common";

/**
 * One recorded decision or denial.
 * `allowed` is false for policy rejections. `reasonCode` is a stable token,
 * not a paragraph and not a copy of a provider payload.
 * `delta` may summarize changed fields. It must not contain secrets, raw bank
 * documents, or access tokens.
 * `evidenceRefs` point at plan ids, forecast hashes, or provider run ids.
 */
export const auditEventSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    timestamp: z.string().datetime({ offset: true }),
    actor: actorSchema,
    eventType: z.string().min(1),
    workItemId: idSchema.optional(),
    allowed: z.boolean(),
    reasonCode: z.string().min(1),
    beforeHash: z.string().min(1).optional(),
    afterHash: z.string().min(1).optional(),
    delta: z.record(z.string(), z.unknown()).optional(),
    evidenceRefs: z.array(z.string()),
    providerRunId: idSchema.optional(),
  })
  .strict();

/** See `auditEventSchema`. */
export type AuditEvent = z.infer<typeof auditEventSchema>;

/**
 * One outbound attempt to a real provider.
 * `sessionId` is required so a run cannot be read from another demo session.
 * The plan's sketch omitted this field; the session-scoped collection requires it.
 * `requestId` is our id. `externalReference` is the provider's id, when one was returned.
 * Status `completed` is legal only after a real response. Fixtures must not mark
 * a run completed to decorate the UI.
 */
export const providerRunSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    provider: providerNameSchema,
    operation: z.string().min(1),
    requestId: z.string().min(1),
    status: providerRunStatusSchema,
    startedAt: z.string().datetime({ offset: true }),
    finishedAt: z.string().datetime({ offset: true }).optional(),
    externalReference: z.string().min(1).optional(),
    errorCode: z.string().min(1).optional(),
  })
  .strict();

/** See `providerRunSchema`. */
export type ProviderRun = z.infer<typeof providerRunSchema>;
