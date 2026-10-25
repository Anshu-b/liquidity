/**
 * @module
 * Claude explainer. One Messages API call, no tools, no plan selection.
 * `evidenceRefs` are the facts, normally the return value of `explanationFacts`.
 * Model text that cites a dollar amount outside those facts is discarded.
 */
import { randomUUID } from "node:crypto";
import type {
  ClaudeAdapter,
  ClaudeExplainRequest,
  ClaudeExplainResult,
  ProviderCapabilities,
  ProviderHealth,
} from "@/lib/contracts";
import { claudeExplainRequestSchema, claudeExplainResultSchema } from "@/lib/contracts";
import type { ResponseProvenance } from "@/lib/contracts";
import { ProviderHttpError } from "@/lib/providers/errors";
import { logFixtureFallback, requestJson } from "@/lib/providers/http";
import { selectProviderMode } from "@/lib/providers/mode";
import type { AdapterOptions } from "@/lib/providers/options";
import { resolveLog } from "@/lib/providers/options";
import {
  ANTHROPIC_MESSAGES_URL,
  ANTHROPIC_VERSION,
  CLAUDE_ATTEMPT_TIMEOUT_MS,
  CLAUDE_MAX_OUTPUT_TOKENS,
  EXPLAINER_SYSTEM_PROMPT,
  readClaudeConfig,
} from "@/lib/agents/explainer/config";
import { uncitedDollarTokens } from "@/lib/agents/explainer/dollars";
import { templateExplanation } from "@/lib/agents/explainer/template";
import { z } from "zod";

const PURPOSE = "Explains a stored plan. Cannot approve, execute, or change a balance.";

const modelTextSchema = z
  .object({
    summary: z.string().min(1),
    tradeoff: z.string().min(1),
    citedFacts: z.array(z.string()).optional(),
  })
  .passthrough();

const messageSchema = z
  .object({
    id: z.string().min(1).optional(),
    content: z.array(
      z
        .object({
          type: z.string(),
          text: z.string().optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

/**
 * Builds the explainer.
 *
 * @param options - Environment, fetch, and clock.
 * @returns An adapter whose `explain` input evidence list is the citable facts.
 * Side effects: none until a method is called.
 */
export function createClaudeAdapter(options: AdapterOptions = {}): ClaudeAdapter {
  const env = options.env ?? process.env;
  const config = readClaudeConfig(env);
  const selection = selectProviderMode(env, config.apiKey);
  const log = resolveLog(options);
  const live = selection.mode === "live" && config.apiKey !== null;
  const apiKey = config.apiKey;
  let verified = false;
  let failureReason: string | null = null;

  function fallback(
    facts: readonly string[],
    modelStatus: ClaudeExplainResult["modelStatus"],
    why: string,
  ) {
    return claudeExplainResultSchema.parse({
      answer: templateExplanation(facts),
      evidenceRefs: [...facts],
      modelStatus,
      requestId: `explain-${randomUUID()}`,
      provenance: "fixture" satisfies ResponseProvenance,
      fallbackReason: why,
    });
  }

  return {
    getCapabilities(): ProviderCapabilities {
      return {
        provider: "claude",
        operations: ["explain"],
        enabled: live,
      };
    },

    async healthCheck(): Promise<ProviderHealth> {
      if (!live) {
        return health("not_configured", false, "fixture", selection.reason ?? "fixture mode");
      }
      if (failureReason) {
        return health("degraded", false, "fixture", failureReason);
      }
      if (!verified) {
        return health(
          "connected",
          false,
          "fixture",
          "API key configured; verified on first explanation",
        );
      }
      return health("connected", true, "live");
    },

    async explain(input: ClaudeExplainRequest): Promise<ClaudeExplainResult> {
      const parsed = claudeExplainRequestSchema.parse(input);
      const facts = parsed.evidenceRefs;
      if (!live || !apiKey) {
        return fallback(facts, "unavailable", selection.reason ?? "fixture mode");
      }
      try {
        const response = await requestJson({
          provider: "claude",
          url: ANTHROPIC_MESSAGES_URL,
          init: {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-api-key": apiKey,
              "anthropic-version": ANTHROPIC_VERSION,
            },
            body: JSON.stringify({
              model: config.model,
              max_tokens: CLAUDE_MAX_OUTPUT_TOKENS,
              system: EXPLAINER_SYSTEM_PROMPT,
              messages: [{ role: "user", content: userPrompt(parsed.message, facts) }],
              output_config: { effort: "low" },
            }),
          },
          attemptTimeoutMs: CLAUDE_ATTEMPT_TIMEOUT_MS,
          totalBudgetMs: options.totalBudgetMs,
          retryNetwork: true,
          retryStatuses: [429, 500, 502, 503, 529],
          fetchImpl: options.fetchImpl,
          createSignal: options.createSignal,
        });
        const message = messageSchema.parse(response.body);
        const text = message.content
          .filter((block) => block.type === "text" && block.text)
          .map((block) => block.text ?? "")
          .join("\n")
          .trim();
        const answer = answerFromModel(text, facts);
        if (!answer) {
          const why = "Model text cited a dollar amount that is not in the facts.";
          logFixtureFallback("claude", "explain", why, log);
          verified = false;
          failureReason = why;
          return fallback(facts, "unavailable", why);
        }
        verified = true;
        failureReason = null;
        return claudeExplainResultSchema.parse({
          answer: answer.text,
          evidenceRefs: answer.cited,
          modelStatus: "completed",
          requestId: safeRequestId(message.id),
          provenance: "live",
        });
      } catch (error) {
        const timedOut = error instanceof ProviderHttpError && error.kind === "timeout";
        const why =
          error instanceof ProviderHttpError ? error.message : "Claude response was not usable.";
        logFixtureFallback("claude", "explain", why, log);
        verified = false;
        failureReason = why;
        return fallback(facts, timedOut ? "timed_out" : "unavailable", why);
      }
    },
  };
}

/**
 * @param message - The person's question.
 * @param facts - Citable sentences.
 * @returns The user turn. Facts are numbered so the model can copy them.
 * Side effects: none.
 */
function userPrompt(message: string, facts: readonly string[]): string {
  const lines =
    facts.length === 0 ? "(none)" : facts.map((fact, index) => `${index + 1}. ${fact}`).join("\n");
  return `User question:\n${message}\n\nFACTS:\n${lines}`;
}

/**
 * @param text - Combined text blocks from the Messages response.
 * @param facts - Citable sentences.
 * @returns The answer and the facts it named, or null when a dollar figure is unsupported.
 * Side effects: none.
 */
function answerFromModel(
  text: string,
  facts: readonly string[],
): { text: string; cited: string[] } | null {
  if (text.length === 0) return null;
  let raw = text.trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced?.[1]) raw = fenced[1].trim();
  let summary = "";
  let tradeoff = "";
  let citedFacts: string[] = [];
  try {
    const parsed = modelTextSchema.parse(JSON.parse(raw) as unknown);
    summary = parsed.summary.trim();
    tradeoff = parsed.tradeoff.trim();
    citedFacts = parsed.citedFacts ?? [];
  } catch {
    return null;
  }
  if (citedFacts.some((fact) => !facts.includes(fact))) return null;
  const answer = `${summary} ${tradeoff}`.trim();
  if (uncitedDollarTokens(answer, facts).length > 0) return null;
  return { text: answer, cited: [...facts] };
}

/**
 * @param candidate - Provider message id.
 * @returns The id when it does not look like a credential, otherwise a local id.
 * Side effects: none.
 */
function safeRequestId(candidate: string | undefined): string {
  if (candidate && !/sk-ant-|api[_-]?key|bearer/i.test(candidate)) return candidate.slice(0, 200);
  return `explain-${randomUUID()}`;
}

/**
 * @param status - Connection status.
 * @param verified - True only after a citation-clean explanation in this process.
 * @param provenance - `fixture` when no key is in use.
 * @param fallbackReason - Safe explanation.
 * @returns Provider health. This method does not call the Messages API.
 * Side effects: none.
 */
function health(
  status: ProviderHealth["status"],
  verified: boolean,
  provenance: ResponseProvenance,
  fallbackReason?: string,
): ProviderHealth {
  return {
    name: "claude",
    status,
    purpose: PURPOSE,
    liveCallVerified: verified,
    provenance,
    ...(verified ? { lastVerifiedAt: new Date().toISOString() } : {}),
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}
