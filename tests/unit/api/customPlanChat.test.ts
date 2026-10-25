/**
 * Custom plan chat uses the sandbox planner. Claude is not called.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/plan-chat/route";
import { resetPlanChatWindow } from "@/app/api/_lib/planChat";
import { registerCustomPlanChat } from "@/app/api/_lib/customPlanChat";
import { describeCustomPlan } from "@/lib/planChat/customBridge";
import { isSensitive } from "@/lib/planChat/guard";
import { SENSITIVE_REFUSAL, UNAVAILABLE_ANSWER } from "@/lib/planChat/messages";
import { defaultSituation, setScenarioAsOfForTests } from "@/lib/custom/situation";

beforeEach(() => {
  resetPlanChatWindow();
  setScenarioAsOfForTests("2026-10-24");
  registerCustomPlanChat();
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("LIQUIDITY_PROVIDER_MODE", "fixture");
  vi.stubEnv("PLAN_CHAT_MESSAGES_URL", "");
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  setScenarioAsOfForTests(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("custom plan chat", () => {
  it("recomputes the sandbox and ignores a client total", () => {
    const described = describeCustomPlan({
      situation: defaultSituation(),
      marketShock: 0,
      modeledTotal: "$9,999.00",
    });
    expect(described.ok).toBe(true);
    if (!described.ok) return;
    const text = described.lines.join("\n");
    expect(text).toContain("Checking shown: $8,500.");
    expect(text).toContain("Savings shown: $14,000.");
    expect(text).not.toContain("$9,999.00");
    expect(text).not.toContain("modeledTotal");
    expect(described.lines.every((line) => !isSensitive(line))).toBe(true);
  });

  it("refuses a sensitive custom question without calling Claude", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/plan-chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          screen: "custom",
          question: "What is the account number?",
          situation: defaultSituation(),
        }),
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: "refused_sensitive",
      answer: SENSITIVE_REFUSAL,
    });
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("says the assistant is unavailable for a real plan question when no key is set", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/plan-chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          screen: "custom",
          question: "What fees are included?",
          situation: defaultSituation(),
          marketShock: 0.25,
        }),
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: "unavailable",
      answer: UNAVAILABLE_ANSWER,
    });
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
