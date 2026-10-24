/**
 * @module
 * Claude explainer settings.
 *
 * The model id is the current Claude Sonnet on the Messages API as of
 * 2026-10-24 (`claude-sonnet-5-5`). Override it with `ANTHROPIC_MODEL`.
 * The call does not send tools, so Claude cannot choose or execute a plan.
 */
import { readCredential } from "@/lib/providers/mode";

/** Messages API model id. Not an alias that moves. */
export const DEFAULT_CLAUDE_MODEL_ID = "claude-sonnet-5-5";

/** Messages API version. The Sonnet 5.5 migration guide shows this header still works. */
export const ANTHROPIC_VERSION = "2023-06-01";

/** Messages endpoint. There is no second host. */
export const ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages";

/** Output cap for one short explanation. */
export const CLAUDE_MAX_OUTPUT_TOKENS = 1_024;

/** Per-attempt ceiling. The shared HTTP helper also stops at 8 seconds total. */
export const CLAUDE_ATTEMPT_TIMEOUT_MS = 8_000;

/**
 * Instructions sent as the system prompt. They forbid a new plan and forbid
 * dollar amounts that are not in the fact list.
 */
export const EXPLAINER_SYSTEM_PROMPT = [
  "You explain a funding plan that a deterministic engine already chose.",
  "You must not choose, change, approve, or execute a plan.",
  "You must not invent a dollar amount. Every dollar figure in your reply must appear in FACTS.",
  "Reply with one JSON object and no markdown:",
  '{"summary":"one or two sentences","tradeoff":"one sentence","citedFacts":["exact fact strings you used"]}',
].join(" ");

/** Resolved Claude settings. */
export interface ClaudeConfig {
  apiKey: string | null;
  model: string;
}

/**
 * @param env - Environment map.
 * @returns The key and the model id.
 * Side effects: none.
 */
export function readClaudeConfig(env: Record<string, string | undefined>): ClaudeConfig {
  return {
    apiKey: readCredential(env, "ANTHROPIC_API_KEY"),
    model: readCredential(env, "ANTHROPIC_MODEL") ?? DEFAULT_CLAUDE_MODEL_ID,
  };
}
