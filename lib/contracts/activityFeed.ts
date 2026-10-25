/**
 * @module
 * Read-only activity feed.
 *
 * The HTTP body is a page of events already stored on the session. It does
 * not create audit rows, provider runs, or work items. `eventType` is the
 * stored name. `title` is a display label for that name.
 */
import { z } from "zod";
import {
  actorSchema,
  planStatusSchema,
  providerNameSchema,
  providerRunStatusSchema,
  workStateSchema,
} from "@/lib/contracts/enums";
import { idSchema } from "@/lib/contracts/common";
import { auditEventSchema, providerRunSchema } from "@/lib/contracts/audit";

const requestIdSchema = z.string().min(8).max(200);
const snapshotVersionSchema = z.number().int().nonnegative();

/** How the row should be drawn. Pending and failed are not a completed run. */
export const ACTIVITY_TONES = ["recorded", "pending", "failed", "denied"] as const;
export const activityToneSchema = z.enum(ACTIVITY_TONES);
/** See `ACTIVITY_TONES`. */
export type ActivityTone = z.infer<typeof activityToneSchema>;

/**
 * One feed row.
 * `id` is the stored audit id. `details` holds scalar fields copied from the
 * audit delta. Emails, prompts, and `result.text` are not fields.
 * `externalReference` is the provider's run id when one was stored.
 */
export const activityEventSchema = z
  .object({
    id: idSchema,
    timestamp: z.string().datetime({ offset: true }),
    actor: actorSchema,
    eventType: z.string().min(1),
    title: z.string().min(1),
    allowed: z.boolean(),
    reasonCode: z.string().min(1),
    planId: idSchema.optional(),
    planVersion: z.number().int().positive().optional(),
    snapshotVersion: snapshotVersionSchema.optional(),
    workItemId: idSchema.optional(),
    providerRunId: idSchema.optional(),
    externalReference: z.string().min(1).optional(),
    providerStatus: providerRunStatusSchema.optional(),
    provider: providerNameSchema.optional(),
    tone: activityToneSchema,
    details: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  })
  .strict();

/** See `activityEventSchema`. */
export type ActivityEvent = z.infer<typeof activityEventSchema>;

/**
 * Success body for `GET /api/activity`.
 * `nextCursor` is null on the last page. Events are oldest first.
 * Replaying them is a client concern and does not call this route again
 * unless the person leaves replay.
 */
export const activityFeedResponseSchema = z
  .object({
    events: z.array(activityEventSchema),
    nextCursor: z.string().min(1).nullable(),
    snapshotVersion: snapshotVersionSchema,
    requestId: requestIdSchema,
  })
  .strict();

/** See `activityFeedResponseSchema`. */
export type ActivityFeedResponse = z.infer<typeof activityFeedResponseSchema>;

/** Slim work-item fields joined onto an audit row. Not a second work-item type. */
const activityWorkRefSchema = z
  .object({
    id: idSchema,
    planId: idSchema.optional(),
    state: workStateSchema,
    snapshotVersion: snapshotVersionSchema,
    title: z.string().min(1),
  })
  .strict();

/** Slim plan fields joined onto an audit row. Actions and facts stay off this read. */
const activityPlanRefSchema = z
  .object({
    id: idSchema,
    version: z.number().int().positive(),
    snapshotVersion: snapshotVersionSchema,
    status: planStatusSchema,
    invalidated: z.boolean(),
    selected: z.boolean(),
  })
  .strict();

/**
 * Session-scoped rows the feed is built from.
 * The query that returns this object does not write.
 */
export const activitySourcesSchema = z
  .object({
    audits: z.array(auditEventSchema),
    runs: z.array(providerRunSchema),
    workItems: z.array(activityWorkRefSchema),
    plans: z.array(activityPlanRefSchema),
    snapshotVersion: snapshotVersionSchema,
  })
  .strict();

/** See `activitySourcesSchema`. */
export type ActivitySources = z.infer<typeof activitySourcesSchema>;
