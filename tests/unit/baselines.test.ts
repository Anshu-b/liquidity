import { describe, expect, it } from "vitest";
import { alexPersona } from "@/lib/demo";
import { buildBaseline } from "@/lib/finance";
import { decide, sumKind, toOptimizeInput } from "./support";

describe("baselines", () => {
  const input = toOptimizeInput(alexPersona);
  const chosen = decide(alexPersona);

  it("leaves checking-only infeasible and does not invent a cheaper cost", () => {
    const baseline = buildBaseline("checking_only", input, input.obligationIds);
    expect(baseline.status).toBe("infeasible");
    expect(baseline.estimatedCostCents).toBeNull();
    expect(chosen.plan.status).toBe("conditional");
  });

  it("matches the on-time savings identity when checking then savings is allowed", () => {
    const baseline = buildBaseline("checking_then_savings", input, input.obligationIds);
    expect(baseline.status).toBe("conditional");
    expect(sumKind(baseline.actions, "savings_transfer")).toBe(151_900);
  });

  it("rejects paying on the due date when the policy requires a buffer", () => {
    const baseline = buildBaseline("fixed_due_date", input, input.obligationIds);
    expect(baseline.status).toBe("infeasible");
    expect(baseline.explanationFacts.join(" ")).toContain("payment buffer");
  });
});
