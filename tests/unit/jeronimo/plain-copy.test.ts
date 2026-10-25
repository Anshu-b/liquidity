import { describe, expect, it } from "vitest";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
import { applyAnalysisResult } from "@/components/jeronimo/state/model";
import {
  RAW_CODE,
  candidateTitle,
  holdingWithKind,
  plainSentence,
} from "@/components/jeronimo/state/plainCopy";

describe("plain decision copy", () => {
  it("uses NVIDIA for the NVDA lot everywhere the diagram and the plan name it", () => {
    expect(holdingWithKind("NVDA")).toBe("NVIDIA (stock)");
    expect(holdingWithKind("NVIDIA")).toBe("NVIDIA (stock)");
    expect(holdingWithKind("US_EQUITY:NVDA")).toBe("NVIDIA (stock)");
    expect(holdingWithKind("NVDA")).not.toContain("NVDA");
  });

  it("turns a never-sell code into a sentence", () => {
    const text = plainSentence("POLICY_ASSET_PROTECTED: US_EQUITY:NVDA is blocked by never_sell.");
    expect(text).toBe("You chose to never sell NVIDIA, so this plan leaves it alone.");
    expect(text).not.toMatch(RAW_CODE);
  });

  it("turns a cent shortfall into dollars", () => {
    const text = plainSentence("Conditional lane is short 178500 cents against a reserve floor.");
    expect(text).toBe("This path would leave you $1,785 short of your safety cushion.");
    expect(text).not.toMatch(/\.00\b/);
    const odd = plainSentence("Conditional lane is short 19499 cents against a reserve floor.");
    expect(odd).toBe("This path would leave you $194.99 short of your safety cushion.");
    expect(text).not.toMatch(/\bcents\b/i);
    expect(text).not.toMatch(RAW_CODE);
  });

  it("keeps the shell decision free of codes, cent words, and ISO dates", () => {
    const requestId = "55555555-5555-4555-8555-555555555555";
    const applied = applyAnalysisResult({
      aborted: false,
      callRequestId: requestId,
      latestRequestId: requestId,
      body: runJeronimoShellAnalysis({ protectNvda: true, requestId }, "req_plain"),
    });
    expect(applied.status).toBe("applied");
    if (applied.status !== "applied") return;
    const view = applied.view;
    const blobs = [
      view.why ?? "",
      view.reason ?? "",
      view.fundingWhen ?? "",
      view.fundingWhenLabel,
      view.checkoutMethod ?? "",
      view.checkoutDetail ?? "",
      view.fundingSource ?? "",
      view.risk ?? "",
      ...view.constraints,
      ...view.nextSteps,
      ...view.candidates.flatMap((candidate) => [candidate.label, candidate.summary ?? ""]),
      ...view.raw.candidates.map((candidate) => candidateTitle(candidate)),
      ...view.raw.candidates.flatMap((candidate) =>
        candidate.rejectionReasons.map((reason) => plainSentence(reason.text)),
      ),
      ...view.raw.candidates.flatMap((candidate) =>
        candidate.flows.flatMap((flow) => flow.constraintIds.map((item) => plainSentence(item))),
      ),
    ];
    for (const blob of blobs) {
      expect(blob, blob).not.toMatch(RAW_CODE);
      expect(blob, blob).not.toMatch(/\bcents\b/i);
      expect(blob, blob).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
    const statement = view.raw.timeline.markers.find(
      (marker) =>
        marker.kind === "statement" && marker.amountCents === view.raw.purchaseAmountCents,
    );
    expect(statement?.date).toBe("2026-11-18");
    expect(view.fundingWhenLabel).toBe("Statement due");
    expect(view.fundingWhen).toBe("Nov 18");
    const titles = view.raw.candidates.map((candidate) => candidateTitle(candidate));
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles).toEqual(
      expect.arrayContaining(["Sell DROP (stock) + ORCH (ETF)", "Sell PEAK (stock)"]),
    );
  });
});
