/**
 * Recovery chip. A live completion shows the six fields. A fixture is not a finished run.
 * An engine id is labeled "Engine pick" and is not shown as CREAO's.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentPanel } from "@/components/demo/AgentPanel";
import { createInitialDemoState } from "@/components/demo/state/reducer";
import { buildDemoScreenModel } from "@/components/demo/view-model/fromFixtures";
import { recoveryCreao } from "@/components/demo/view-model/fromEngine";
import type { AutopilotModel } from "@/components/demo/view-model/types";
import { alexOracle, alexPersona, jordanOracle, jordanPersona } from "@/lib/demo";
import type { RecoveryStatusResponse } from "@/lib/contracts";

const fields = {
  failureCause: "Payroll was delayed.",
  comparison: "Waiting keeps the due date missed.",
  proposal: "Recompute the savings candidate.",
  evidence: ["payroll-delayed"],
  nextQuestion: "Recompute now?",
  proposedCandidateId: "checking-then-savings",
  recommendedCandidateId: "checking-then-savings",
  recommendationSource: "creao" as const,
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
    expect(shown.recommendedCandidateId).toBe(fields.recommendedCandidateId);
    expect(shown.recommendationSource).toBe("creao");
    expect(panelText(shown)).toContain("CREAO pick");
    expect(panelText(shown)).not.toContain("Engine pick");

    const engine: RecoveryStatusResponse = {
      recoveryRunId: "creao-engine-1",
      status: "completed",
      failureCause: fields.failureCause,
      comparison: fields.comparison,
      proposal: fields.proposal,
      evidence: fields.evidence,
      nextQuestion: fields.nextQuestion,
      recommendedCandidateId: "checking-then-savings",
      recommendationSource: "engine",
      evidenceRefs: fields.evidence,
      requestId: "req-engine",
      provenance: "live",
    };
    const engineChip = recoveryCreao(true, engine);
    expect(engineChip.proposedCandidateId).toBeUndefined();
    expect(engineChip.recommendedCandidateId).toBe("checking-then-savings");
    expect(engineChip.recommendationSource).toBe("engine");
    expect(panelText(engineChip)).toContain("Engine pick");
    expect(panelText(engineChip)).toContain("checking-then-savings");
    expect(panelText(engineChip)).not.toContain("CREAO pick");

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
    expect(panelText(failed)).not.toContain("Engine pick");
    expect(panelText(failed)).not.toContain("CREAO pick");
  });
});

/**
 * @param creao - Recovery chip from the view model.
 * @returns The recovery panel markup.
 * Side effects: none.
 */
function panelText(creao: AutopilotModel["creao"]): string {
  const state = createInitialDemoState({
    jordanNeedCents: jordanOracle.needCents,
    jordanHorizonDays: jordanOracle.horizonDays,
    jordanRepaymentMonths: jordanOracle.repaymentMonths,
  });
  const model = buildDemoScreenModel({
    state,
    alexSeed: alexPersona,
    alexOracle,
    jordanSeed: jordanPersona,
    jordanOracle,
  });
  return renderToStaticMarkup(
    createElement(AgentPanel, { autopilot: { ...model.autopilot, creao } }),
  );
}
