/**
 * Wire-contract tests. No server is started.
 */
import { describe, expect, it } from "vitest";
import {
  apiErrorBody,
  createSessionRequestSchema,
  httpStatusForError,
  workActionRequestSchema,
} from "@/lib/contracts";

describe("session requests", () => {
  it("accepts the two public personas and rejects test-only ids", () => {
    expect(createSessionRequestSchema.parse({ personaId: "alex" }).personaId).toBe("alex");
    expect(createSessionRequestSchema.parse({ personaId: "jordan", reset: true }).reset).toBe(true);
    expect(createSessionRequestSchema.safeParse({ personaId: "T01" }).success).toBe(false);
    expect(
      createSessionRequestSchema.safeParse({ personaId: "alex", secret: "nope" }).success,
    ).toBe(false);
  });
});

describe("action requests", () => {
  it("parses execute so the handler can reject it with 403 instead of 400", () => {
    const parsed = workActionRequestSchema.parse({
      workItemId: "work-1",
      action: "execute",
      expectedSnapshotVersion: 3,
      idempotencyKey: "idem-key-1",
    });
    expect(parsed.action).toBe("execute");
  });
});

describe("api errors", () => {
  it("maps the plan's status codes and refuses secret-looking messages", () => {
    expect(httpStatusForError("STALE_VERSION")).toBe(409);
    expect(httpStatusForError("FORBIDDEN")).toBe(403);
    expect(httpStatusForError("PROVIDER_UNAVAILABLE")).toBe(503);
    const body = apiErrorBody("UNAUTHENTICATED", "Session expired.", "req-12345678");
    expect(body.error.retryable).toBe(false);
    expect(() => apiErrorBody("INVALID_INPUT", "bad api_key sk-ant-abc", "req-12345678")).toThrow(
      /secret/,
    );
  });
});
