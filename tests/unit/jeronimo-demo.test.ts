/**
 * Jeronimo stage rules, stale responses, and the infeasible sentence.
 * Amounts are integer cents. The sample bodies are not engine results.
 */
import { describe, expect, it } from "vitest";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
import { fundingAnalysisSchema } from "@/lib/contracts/fundingAnalysis";
import { JERONIMO_PURCHASE_CENTS, jeronimoPersona } from "@/lib/demo/jeronimo/fixture";
import {
  applyAnalysisResult,
  checkingSharePercent,
  diffRecommendations,
  entranceMs,
  nextStage,
  parseRecommendation,
  previousStage,
  problemHeadline,
  resetTwist,
  shouldAnimateAsFeasible,
  statusLabel,
} from "@/components/jeronimo/state/model";
import { feasibleAnalysis, infeasibleAnalysis } from "@/tests/support/fundingAnalysisSample";

describe("Jeronimo stage flow", () => {
  it("walks problem through explain and stops at the ends", () => {
    expect(nextStage("problem")).toBe("analyze");
    expect(nextStage("reveal")).toBe("stress");
    expect(nextStage("stress")).toBe("explain");
    expect(nextStage("explain")).toBe("explain");
    expect(previousStage("analyze")).toBe("problem");
    expect(previousStage("problem")).toBe("problem");
  });

  it("resets the twist to the fixture defaults", () => {
    const twist = resetTwist();
    expect(twist.purchaseAmountCents).toBe(JERONIMO_PURCHASE_CENTS);
    expect(twist.protectNvda).toBe(true);
    expect(twist.marketShock).toBe(0);
    expect(twist.paycheckDate).toBe(jeronimoPersona.inflows[0]?.expectedOn);
    expect(twist.reserveFloorCents).toBe(jeronimoPersona.policy.checkingFloorCents);
  });

  it("states the problem in the required sentence", () => {
    expect(problemHeadline(1_850_000, 240_000)).toBe(
      "Jeronimo has $18,500 invested. So why can't he comfortably cover a $2,400 group dinner?",
    );
    expect(checkingSharePercent(45_000, 1_850_000)).toBe(2.4);
  });

  it("skips the entrance when motion is reduced", () => {
    expect(entranceMs(true)).toBe(0);
    expect(entranceMs(false)).toBe(700);
  });
});

describe("Jeronimo analysis application", () => {
  it("accepts the sample bodies", () => {
    expect(fundingAnalysisSchema.safeParse(feasibleAnalysis()).success).toBe(true);
    expect(fundingAnalysisSchema.safeParse(infeasibleAnalysis()).success).toBe(true);
  });

  it("drops a stale or aborted body and applies an infeasible one", () => {
    const infeasible = { requestId: "req-1", analysis: infeasibleAnalysis() };
    expect(
      applyAnalysisResult({
        aborted: false,
        callRequestId: "req-1",
        latestRequestId: "req-2",
        body: infeasible,
      }),
    ).toEqual({ status: "dropped", reason: "stale" });
    expect(
      applyAnalysisResult({
        aborted: true,
        callRequestId: "req-1",
        latestRequestId: "req-1",
        body: infeasible,
      }).status,
    ).toBe("dropped");
    expect(
      applyAnalysisResult({
        aborted: false,
        callRequestId: "req-1",
        latestRequestId: "req-1",
        body: { requestId: "req-1" },
      }),
    ).toEqual({ status: "dropped", reason: "unreadable" });

    const applied = applyAnalysisResult({
      aborted: false,
      callRequestId: "req-1",
      latestRequestId: "req-1",
      body: infeasible,
    });
    expect(applied.status).toBe("applied");
    if (applied.status !== "applied") return;
    expect(applied.view.infeasible).toBe(true);
    expect(statusLabel(applied.view)).toBe(
      "No feasible funding strategy found under your current constraints.",
    );
    expect(statusLabel(applied.view)).not.toMatch(/\bfunded\b/i);
    expect(shouldAnimateAsFeasible(applied.view)).toBe(false);
    expect(applied.view.candidates.every((row) => !row.recommended)).toBe(true);
  });

  it("applies the engine shell response and does not call an infeasible plan funded", () => {
    const requestId = "22222222-2222-4222-8222-222222222222";
    const body = runJeronimoShellAnalysis(
      { protectNvda: true, marketShock: 0, requestId },
      "req_x",
    );
    const applied = applyAnalysisResult({
      aborted: false,
      callRequestId: requestId,
      latestRequestId: requestId,
      body,
    });
    expect(applied.status).toBe("applied");
    if (applied.status !== "applied") return;
    expect(applied.view.planStatus).toBe(body.analysis.status);
    expect(applied.view.raw.recommendedCandidateId).toBe(body.analysis.recommendedCandidateId);
    expect(statusLabel(applied.view)).not.toMatch(/\b(funded|safe|approved)\b/i);

    const debit = runJeronimoShellAnalysis({ checkout: "debit", requestId }, "req_x");
    const debitApplied = applyAnalysisResult({
      aborted: false,
      callRequestId: requestId,
      latestRequestId: requestId,
      body: debit,
    });
    expect(debitApplied.status).toBe("applied");
    if (debitApplied.status !== "applied") return;
    expect(debitApplied.view.infeasible).toBe(true);
    expect(shouldAnimateAsFeasible(debitApplied.view)).toBe(false);
    expect(statusLabel(debitApplied.view)).not.toMatch(/\bfunded\b/i);
  });

  it("applies a body that omits requestId when the call is still current", () => {
    const applied = parseRecommendation(feasibleAnalysis(), "req-9");
    expect(applied?.planStatus).toBe("feasible");
    expect(applied?.checkoutMethod).toBe("Credit card");
    expect(applied?.checkoutDetail).toMatch(/Checking does not/);
    expect(applied?.fundingWhen).toBe("Nov 18");
    expect(applied?.fundingWhenLabel).toBe("Funding needed");
    expect(applied?.fundingWhen).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(shouldAnimateAsFeasible(applied!)).toBe(true);
  });

  it("marks a new recommendation as a strong change and a cost-only edit as subtle", () => {
    const first = parseRecommendation(feasibleAnalysis("Card, then savings"), "req-1");
    const next = parseRecommendation(infeasibleAnalysis(), "req-2");
    expect(first && next).toBeTruthy();
    if (!first || !next) return;
    const strong = diffRecommendations(first, next);
    expect(strong.emphasis).toBe("strong");
    expect(strong.lines.some((line) => line.label === "Recommendation")).toBe(true);

    const same = parseRecommendation(feasibleAnalysis("Card, then savings"), "req-3");
    if (!same) return;
    same.costCents = 800;
    const subtle = diffRecommendations(first, same);
    expect(subtle.emphasis).toBe("subtle");
    expect(diffRecommendations(null, first).lines).toEqual([]);
  });

  it("names the NVIDIA lot and the 5 cent cost after the lock is removed", () => {
    const requestId = "33333333-3333-4333-8333-333333333333";
    const before = applyAnalysisResult({
      aborted: false,
      callRequestId: requestId,
      latestRequestId: requestId,
      body: runJeronimoShellAnalysis({ protectNvda: true, requestId }, "req_x"),
    });
    const afterId = "44444444-4444-4444-8444-444444444444";
    const after = applyAnalysisResult({
      aborted: false,
      callRequestId: afterId,
      latestRequestId: afterId,
      body: runJeronimoShellAnalysis({ protectNvda: false, requestId: afterId }, "req_y"),
    });
    expect(before.status).toBe("applied");
    expect(after.status).toBe("applied");
    if (before.status !== "applied" || after.status !== "applied") return;
    expect(before.view.costCents).toBe(5_915);
    expect(after.view.costCents).toBe(5);
    const statement = before.view.raw.timeline.markers.find(
      (marker) =>
        marker.kind === "statement" && marker.amountCents === before.view.raw.purchaseAmountCents,
    );
    expect(statement?.date).toBe("2026-11-18");
    expect(before.view.fundingWhenLabel).toBe("Statement due");
    expect(before.view.fundingWhen).toBe("Nov 18");
    expect(before.view.why ?? "").not.toMatch(/US_EQUITY|never_sell|POLICY_|_/);
    expect(before.view.constraints.join(" ")).toContain(
      "You chose to never sell NVIDIA, so this plan leaves it alone.",
    );
    expect(before.view.candidates.map((candidate) => candidate.label)).toEqual(
      expect.arrayContaining(["Sell DROP (stock) + ORCH (ETF)", "Sell PEAK (stock)"]),
    );
    expect(new Set(before.view.candidates.map((candidate) => candidate.label)).size).toBe(
      before.view.candidates.length,
    );
    const change = diffRecommendations(before.view, after.view);
    expect(change.lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "Sale", next: expect.stringContaining("NVIDIA") }),
        expect.objectContaining({
          label: "Modeled cost",
          previous: "$59.15",
          next: "$0.05",
        }),
      ]),
    );
  });
});
