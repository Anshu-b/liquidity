/**
 * Claude explainer. No network. Facts are the only citable dollar amounts.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createClaudeAdapter, uncitedDollarTokens } from "@/lib/agents";
import { claudeExplainResultSchema } from "@/lib/contracts";
import { explanationFacts, optimizeFunding } from "@/lib/finance";
import { loadTestingPersona, toOptimizeInput } from "../support";

const FACT = "Modeled incremental cash cost is $1,519.00.";

describe("dollar citation", () => {
  it("allows an equivalent format and rejects a figure that is not in the facts", () => {
    expect(uncitedDollarTokens("The cost is $1,519.", [FACT])).toEqual([]);
    expect(uncitedDollarTokens("The cost is $1519.00.", [FACT])).toEqual([]);
    expect(uncitedDollarTokens("The cost is $9,999.00.", [FACT])).toEqual(["$9,999.00"]);
    expect(uncitedDollarTokens("The cost is $1,519.001.", [FACT])).toEqual(["$1,519.001"]);
  });
});

describe("createClaudeAdapter", () => {
  it("quotes engine facts in fixture mode and does not call the network", async () => {
    const fetchImpl = vi.fn();
    const decision = optimizeFunding(toOptimizeInput(loadTestingPersona("t01")));
    const facts = explanationFacts(decision);
    const adapter = createClaudeAdapter({ env: {}, fetchImpl });
    const result = await adapter.explain({
      message: "Why this plan?",
      evidenceRefs: facts,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.provenance).toBe("fixture");
    expect(result.modelStatus).toBe("unavailable");
    expect(uncitedDollarTokens(result.answer, facts)).toEqual([]);
    expect(claudeExplainResultSchema.parse(result).provenance).toBe("fixture");
    const health = await adapter.healthCheck();
    expect(health.status).toBe("not_configured");
    expect(health.liveCallVerified).toBe(false);
  });

  it("keeps a citation-clean model reply and discards one that invents a dollar amount", async () => {
    const calls: { url: string; body: string }[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body) });
      const payload = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      const invented = payload.messages[0]?.content.includes("invent");
      const text = invented
        ? JSON.stringify({
            summary: "Move $9,999.00 instead.",
            tradeoff: "That is a different plan.",
            citedFacts: [FACT],
          })
        : JSON.stringify({
            summary: FACT,
            tradeoff: "The engine already chose this path.",
            citedFacts: [FACT],
          });
      return new Response(
        JSON.stringify({
          id: "msg_test",
          content: [{ type: "text", text }],
        }),
        { status: 200 },
      );
    });
    const adapter = createClaudeAdapter({
      env: { ANTHROPIC_API_KEY: "sk-ant-test-key", LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    });
    const clean = await adapter.explain({ message: "Why?", evidenceRefs: [FACT] });
    expect(clean.provenance).toBe("live");
    expect(clean.modelStatus).toBe("completed");
    expect(clean.answer).toContain("$1,519.00");
    expect(calls[0]?.url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0]?.body).not.toContain('"tools"');
    expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({ model: "claude-sonnet-5-5" });

    const rejected = await adapter.explain({
      message: "invent a number",
      evidenceRefs: [FACT],
    });
    expect(rejected.provenance).toBe("fixture");
    expect(rejected.modelStatus).toBe("unavailable");
    expect(rejected.answer).not.toContain("$9,999.00");
    expect(uncitedDollarTokens(rejected.answer, [FACT])).toEqual([]);
  });

  it("reports connected before the first call and live only after a citation-clean reply", async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          id: "msg_test",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                summary: FACT,
                tradeoff: "The engine already chose this path.",
                citedFacts: [FACT],
              }),
            },
          ],
        }),
        { status: 200 },
      );
    });
    const adapter = createClaudeAdapter({
      env: { ANTHROPIC_API_KEY: "sk-ant-test-key", LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    });
    const before = await adapter.healthCheck();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(before.status).toBe("connected");
    expect(before.liveCallVerified).toBe(false);
    expect(before.provenance).toBe("fixture");
    expect(before.fallbackReason).toBe("API key configured; verified on first explanation");
    const explained = await adapter.explain({ message: "Why?", evidenceRefs: [FACT] });
    expect(explained.provenance).toBe("live");
    const after = await adapter.healthCheck();
    expect(after.status).toBe("connected");
    expect(after.liveCallVerified).toBe(true);
    expect(after.provenance).toBe("live");
  });

  it("reports a timeout and does not include the API key in the fallback", async () => {
    const lines: string[] = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.signal?.aborted) throw init.signal.reason;
      throw new DOMException("The operation was aborted", "TimeoutError");
    });
    const adapter = createClaudeAdapter({
      env: { ANTHROPIC_API_KEY: "sk-ant-test-key", LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
      log: (line) => lines.push(line),
      createSignal: () => AbortSignal.abort(new DOMException("timeout", "TimeoutError")),
    });
    const result = await adapter.explain({ message: "Why?", evidenceRefs: [FACT] });
    expect(result.modelStatus).toBe("timed_out");
    expect(result.provenance).toBe("fixture");
    expect(lines.join("\n")).not.toContain("sk-ant-test-key");
    expect(result.fallbackReason).not.toContain("sk-ant-test-key");
    const health = await adapter.healthCheck();
    expect(health.status).toBe("degraded");
    expect(health.liveCallVerified).toBe(false);
    expect(health.provenance).toBe("fixture");
  });
});

describe("recorded anthropic shape", () => {
  it("is valid JSON with a text block", () => {
    const raw: unknown = JSON.parse(
      readFileSync(new URL("./fixtures/anthropic-message.json", import.meta.url), "utf8"),
    );
    expect(raw).toMatchObject({ content: [{ type: "text" }] });
  });
});
