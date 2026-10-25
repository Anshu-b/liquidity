import { describe, expect, it } from "vitest";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
import { explainLaterFunding } from "@/components/jeronimo/flow/laterFunding";
import { layoutCapitalFlow } from "@/components/jeronimo/flow/layout";
import { applyAnalysisResult } from "@/components/jeronimo/state/model";
import type { FundingAnalysis, FundingFlow } from "@/lib/contracts/fundingAnalysis";

function laterFlows(analysis: FundingAnalysis): FundingFlow[] {
  const layout = layoutCapitalFlow(analysis);
  return [...layout.flows.map((placed) => placed.flow), ...layout.chipFlows].filter(
    (flow) => flow.phase === "later",
  );
}

function expectIdentity(analysis: FundingAnalysis) {
  const account = explainLaterFunding(analysis, laterFlows(analysis));
  const extraCents = account.extras.reduce((sum, extra) => sum + extra.amountCents, 0);
  expect(account.balanced).toBe(true);
  expect(account.statementCents + extraCents).toBe(account.totalCents);
  expect(account.statementCents).toBe(analysis.purchaseAmountCents);
  const statement = analysis.timeline.markers.find(
    (marker) => marker.kind === "statement" && marker.amountCents === analysis.purchaseAmountCents,
  );
  expect(statement).toBeDefined();
  const applied = applyAnalysisResult({
    aborted: false,
    callRequestId: "99999999-9999-4999-8999-999999999999",
    latestRequestId: "99999999-9999-4999-8999-999999999999",
    body: { requestId: "99999999-9999-4999-8999-999999999999", analysis },
  });
  expect(applied.status).toBe("applied");
  if (applied.status !== "applied") return;
  expect(applied.view.fundingWhenLabel).toBe("Statement due");
  expect(applied.view.fundingWhen).toBe("Nov 18");
  expect(statement?.date).toBe("2026-11-18");
}

describe("later funding identity", () => {
  it("equals the dinner statement plus the bills the paycheck does not cover", () => {
    const analysis = runJeronimoShellAnalysis(
      { protectNvda: true, requestId: "66666666-6666-4666-8666-666666666666" },
      "req_later",
    ).analysis;
    expectIdentity(analysis);
    const account = explainLaterFunding(analysis, laterFlows(analysis));
    expect(account.totalCents).toBe(253_500);
    expect(account.extras).toEqual([
      { label: "Rent", amountCents: 90_000 },
      { label: "Phone", amountCents: 5_500 },
      { label: "Card statement", amountCents: 38_000 },
      { label: "Paycheck", amountCents: -120_000 },
    ]);
  });

  it("keeps the same identity after NVIDIA can be sold", () => {
    const analysis = runJeronimoShellAnalysis(
      { protectNvda: false, requestId: "77777777-7777-4777-8777-777777777777" },
      "req_later",
    ).analysis;
    expectIdentity(analysis);
    expect(explainLaterFunding(analysis, laterFlows(analysis)).totalCents).toBe(253_500);
  });

  it("drops the paycheck when it arrives after the statement and still balances", () => {
    const analysis = runJeronimoShellAnalysis(
      {
        protectNvda: true,
        paycheckDate: "2026-11-27",
        requestId: "88888888-8888-4888-8888-888888888888",
      },
      "req_later",
    ).analysis;
    expectIdentity(analysis);
    const account = explainLaterFunding(analysis, laterFlows(analysis));
    expect(account.totalCents).toBe(373_500);
    expect(account.extras.map((extra) => extra.label)).not.toContain("Paycheck");
    expect(
      account.statementCents + account.extras.reduce((sum, extra) => sum + extra.amountCents, 0),
    ).toBe(373_500);
  });
});
