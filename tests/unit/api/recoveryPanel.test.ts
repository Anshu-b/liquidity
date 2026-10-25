/**
 * Recovery chip. A live completion shows the six fields. A fixture is not a finished run.
 */
import { describe, expect, it } from "vitest";
import { recoveryCreao } from "@/components/demo/view-model/fromEngine";
import type { RecoveryStatusResponse } from "@/lib/contracts";

const fields = {
  failureCause: "Payroll was delayed.",
  comparison: "Waiting keeps the due date missed.",
  proposal: "Recompute the savings candidate.",
  evidence: ["payroll-delayed"],
  nextQuestion: "Recompute now?",
  proposedCandidateId: "checking-then-savings",
};

describe("recoveryCreao", () => {
  it("shows a live proposal and keeps a fixture from looking finished", () => {
    const live: RecoveryStatusResponse = {
      recoveryRunId: "creao-live-1",
      status: "completed",
      ...fields,
      evidenceRefs: fields.evidence,
      requestId: "req-1",
      provenance: "live",
    };
    const shown = recoveryCreao(true, live);
    expect(shown.badge).toBe("Live");
    expect(shown.pending).toBe(false);
    expect(shown.failureCause).toBe(fields.failureCause);
    expect(shown.comparison).toBe(fields.comparison);
    expect(shown.proposal).toBe(fields.proposal);
    expect(shown.evidence).toEqual(fields.evidence);
    expect(shown.nextQuestion).toBe(fields.nextQuestion);
    expect(shown.proposedCandidateId).toBe(fields.proposedCandidateId);

    const fixture: RecoveryStatusResponse = {
      recoveryRunId: "creao-fixture-1",
      status: "failed",
      evidenceRefs: [],
      requestId: "req-2",
      provenance: "fixture",
      fallbackReason: "degraded: CREAO completed without a Recovery Investigator proposal",
    };
    const failed = recoveryCreao(true, fixture);
    expect(failed.badge).toBe("Fixture");
    expect(failed.pending).toBe(false);
    expect(failed.body).toContain("without a Recovery Investigator proposal");
    expect(failed.proposal).toBeUndefined();
  });
});
