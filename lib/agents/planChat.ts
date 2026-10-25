/**
 * @module
 * One Claude answer about a plan the route already computed.
 * A missing key or a failed call returns no text. There is no template answer.
 */
import { z } from "zod";
import {
  ANTHROPIC_MESSAGES_URL,
  ANTHROPIC_VERSION,
  CLAUDE_ATTEMPT_TIMEOUT_MS,
  readClaudeConfig,
} from "@/lib/agents/explainer/config";
import { requestJson } from "@/lib/providers/http";
import { selectProviderMode } from "@/lib/providers/mode";
import type { FetchLike } from "@/lib/providers/options";

const messageSchema = z
  .object({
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

/** One chat turn already checked by the route. */
export interface PlanChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Asks Claude to explain the plan text.
 *
 * @param input.system - Instructions plus the PLAN section. No API key.
 * @param input.messages - The question and prior allowed turns.
 * @param input.env - Environment map. Defaults to `process.env`. The key is not logged.
 * @param input.fetchImpl - Optional fetch, used by tests.
 * @returns The model text, or `ok: false` when the key is missing, fixture mode
 *   blocks the call, or the provider errors. A loopback `PLAN_CHAT_MESSAGES_URL`
 *   is the only non-Anthropic host, and only for tests.
 * Side effects: one Messages API call when a key is usable. Does not log the question.
 */
export async function completePlanChat(input: {
  system: string;
  messages: readonly PlanChatTurn[];
  env?: Record<string, string | undefined>;
  fetchImpl?: FetchLike;
}): Promise<{ ok: true; text: string } | { ok: false }> {
  const env = input.env ?? process.env;
  const config = readClaudeConfig(env);
  if (!config.apiKey || input.messages.length === 0) return { ok: false };
  const probe = loopbackMessagesUrl(env);
  const selection = selectProviderMode(env, config.apiKey);
  if (selection.mode !== "live" && probe === null) return { ok: false };
  try {
    const response = await requestJson({
      provider: "claude",
      url: probe ?? ANTHROPIC_MESSAGES_URL,
      init: {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: 400,
          system: input.system,
          messages: input.messages.map((turn) => ({ role: turn.role, content: turn.content })),
          output_config: { effort: "low" },
        }),
      },
      attemptTimeoutMs: CLAUDE_ATTEMPT_TIMEOUT_MS,
      retryNetwork: true,
      retryStatuses: [429, 500, 502, 503, 529],
      fetchImpl: input.fetchImpl,
    });
    const message = messageSchema.parse(response.body);
    const text = message.content
      .filter((block) => block.type === "text" && block.text)
      .map((block) => block.text ?? "")
      .join("\n")
      .trim();
    if (text.length === 0) return { ok: false };
    return { ok: true, text: text.slice(0, 4_000) };
  } catch {
    console.error("plan_chat_failed");
    return { ok: false };
  }
}

/**
 * @param env - Environment map.
 * @returns A loopback messages URL, or null when the override is absent or not local.
 * Side effects: none.
 */
function loopbackMessagesUrl(env: Record<string, string | undefined>): string | null {
  const raw = env.PLAN_CHAT_MESSAGES_URL?.trim() ?? "";
  if (raw.length === 0) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:") return null;
    if (url.hostname !== "127.0.0.1") return null;
    return url.toString();
  } catch {
    return null;
  }
}
