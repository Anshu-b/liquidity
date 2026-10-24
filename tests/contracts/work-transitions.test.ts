/**
 * The work-item graph is a shared contract. These tests lock the actors the
 * plan allows. They do not run a Convex mutation.
 */
import { describe, expect, it } from "vitest";
import { isLegalWorkTransition, nextWorkState } from "@/lib/contracts";

describe("work transitions", () => {
  it("lets the user approve and only the gateway execute", () => {
    expect(isLegalWorkTransition("PROPOSED", "approve", "user")).toBe(true);
    expect(nextWorkState("PROPOSED", "approve", "user")).toBe("APPROVED");
    expect(isLegalWorkTransition("APPROVED", "execute", "gateway")).toBe(true);
    expect(isLegalWorkTransition("APPROVED", "execute", "user")).toBe(false);
    expect(isLegalWorkTransition("PROPOSED", "execute", "user")).toBe(false);
  });

  it("keeps Claude off propose, approve, and execute", () => {
    expect(isLegalWorkTransition("NEW", "propose", "claude")).toBe(false);
    expect(isLegalWorkTransition("PROPOSED", "approve", "claude")).toBe(false);
    expect(isLegalWorkTransition("APPROVED", "execute", "claude")).toBe(false);
    expect(isLegalWorkTransition("NEW", "propose", "creao")).toBe(true);
    expect(isLegalWorkTransition("NEW", "propose", "system")).toBe(true);
  });

  it("sends failure and rejection back through replan", () => {
    expect(nextWorkState("EXECUTING", "error", "provider")).toBe("FAILED");
    expect(nextWorkState("FAILED", "replan", "system")).toBe("PROPOSED");
    expect(nextWorkState("PROPOSED", "reject", "user")).toBe("REJECTED");
    expect(nextWorkState("REJECTED", "replan", "system")).toBe("PROPOSED");
    expect(nextWorkState("PROPOSED", "cancel", "user")).toBe("CANCELLED");
    expect(isLegalWorkTransition("CANCELLED", "replan", "system")).toBe(false);
  });
});
