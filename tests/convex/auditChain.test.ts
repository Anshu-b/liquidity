import { describe, expect, it } from "vitest";
import {
  auditGenesis,
  canonicalAuditBody,
  linkAuditEvent,
  verifyAuditChain,
  type AuditBody,
} from "@/convex/lib/auditChain";
import { sha256Hex, hexEqual } from "@/convex/lib/crypto";
import { containsSecret } from "@/convex/lib/sanitize";

const sessionId = "ses_audit";

function body(overrides: Partial<AuditBody> = {}): AuditBody {
  return {
    sessionId,
    auditEventId: "aud_1",
    timestamp: "2026-10-24T00:00:00.000Z",
    actor: "user",
    eventType: "work_transition",
    allowed: true,
    reasonCode: "TRANSITION_ACCEPTED",
    evidenceRefs: ["plan_1"],
    ...overrides,
  };
}

describe("audit chain", () => {
  it("links the first event to the session genesis and the second event to the first", async () => {
    const genesis = await auditGenesis(sessionId);
    const first = await linkAuditEvent(genesis, body());
    expect(first.beforeHash).toBe(genesis);
    const second = await linkAuditEvent(
      first.afterHash,
      body({ auditEventId: "aud_2", allowed: false, reasonCode: "ILLEGAL_TRANSITION" }),
    );
    expect(second.beforeHash).toBe(first.afterHash);
    const verified = await verifyAuditChain(sessionId, [
      { ...body(), ...first },
      {
        ...body({ auditEventId: "aud_2", allowed: false, reasonCode: "ILLEGAL_TRANSITION" }),
        ...second,
      },
    ]);
    expect(verified).toEqual({ ok: true });
  });

  it("fails verification when a stored field changes", async () => {
    const genesis = await auditGenesis(sessionId);
    const linked = await linkAuditEvent(genesis, body());
    const tampered = await verifyAuditChain(sessionId, [
      { ...body({ allowed: false }), ...linked },
    ]);
    expect(tampered).toEqual({ ok: false, index: 0, reason: "after_hash" });
  });

  it("fails verification when the previous link is swapped", async () => {
    const genesis = await auditGenesis(sessionId);
    const linked = await linkAuditEvent(genesis, body());
    const broken = await verifyAuditChain(sessionId, [
      { ...body(), ...linked, beforeHash: "0".repeat(64) },
    ]);
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.reason).toBe("before_hash");
  });

  it("canonicalizes delta key order", () => {
    const left = canonicalAuditBody(body({ delta: { to: "APPROVED", from: "PROPOSED" } }));
    const right = canonicalAuditBody(body({ delta: { from: "PROPOSED", to: "APPROVED" } }));
    expect(left).toBe(right);
  });

  it("uses SHA-256 and a constant-time hex compare", async () => {
    expect(await sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    const digest = await sha256Hex("token");
    expect(hexEqual(digest, digest)).toBe(true);
    expect(hexEqual(digest, digest.replace("a", "b"))).toBe(false);
    expect(hexEqual("aa", "aaaa")).toBe(false);
  });
});

describe("containsSecret", () => {
  it("rejects credential-shaped deltas and accepts a state change", () => {
    expect(containsSecret({ from: "PROPOSED", to: "APPROVED" })).toBe(false);
    expect(containsSecret({ note: "sessionToken=abc" })).toBe(true);
    expect(containsSecret("sk-ant-example")).toBe(true);
    expect(containsSecret({ header: "Bearer abc" })).toBe(true);
  });
});
