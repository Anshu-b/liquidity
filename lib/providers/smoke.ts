/**
 * @module
 * Live probes for `pnpm smoke:providers`.
 * A missing key is a skip. A fixture fallback is not a pass.
 * Details never include a credential or a response body.
 */
import { z } from "zod";
import {
  ANTHROPIC_MESSAGES_URL,
  ANTHROPIC_VERSION,
  readClaudeConfig,
} from "@/lib/agents/explainer/config";
import { ProviderHttpError } from "@/lib/providers/errors";
import { requestJson } from "@/lib/providers/http";
import { selectProviderMode } from "@/lib/providers/mode";
import { CREAO_ATTEMPT_TIMEOUT_MS, readCreaoConfig } from "@/lib/providers/creao/config";
import { creaoMeSchema } from "@/lib/providers/creao/inbound";
import { NESSIE_TIMEOUT_MS, nessieUrl, readNessieConfig } from "@/lib/providers/nessie/config";
import type { FetchLike } from "@/lib/providers/options";
import { redactSecrets } from "@/lib/providers/redact";

/** One provider line printed by the smoke script. */
export interface ProbeResult {
  provider: "claude" | "creao" | "nessie";
  outcome: "pass" | "fail" | "skip";
  detail: string;
}

/**
 * Probes Claude, CREAO, and Nessie when their keys are set.
 *
 * @param env - Environment. Keys are read and not returned.
 * @param fetchImpl - Fetch implementation. The script uses the global fetch.
 * @returns One result per provider, in a stable order.
 * Side effects: network I/O when a key is present and the mode is not fixture.
 */
export async function probeProviders(
  env: Record<string, string | undefined>,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
): Promise<ProbeResult[]> {
  return [
    await probeClaude(env, fetchImpl),
    await probeCreao(env, fetchImpl),
    await probeNessie(env, fetchImpl),
  ];
}

/**
 * @param results - Probe rows.
 * @returns 1 when any row failed, otherwise 0. Skips do not fail the process.
 * Side effects: none.
 */
export function smokeExitCode(results: readonly ProbeResult[]): number {
  return results.some((result) => result.outcome === "fail") ? 1 : 0;
}

/**
 * @param env - Environment map.
 * @param fetchImpl - Fetch.
 * @returns A Claude probe. The prompt is the single word ok and is not a financial question.
 * Side effects: one Messages API call when the key is set.
 */
async function probeClaude(
  env: Record<string, string | undefined>,
  fetchImpl: FetchLike,
): Promise<ProbeResult> {
  const config = readClaudeConfig(env);
  const gate = gateProbe("claude", env, config.apiKey, "ANTHROPIC_API_KEY is missing");
  if (gate) return gate;
  try {
    const response = await requestJson({
      provider: "claude",
      url: ANTHROPIC_MESSAGES_URL,
      init: {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": config.apiKey ?? "",
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: 32,
          messages: [{ role: "user", content: "Reply with the single word ok." }],
        }),
      },
      attemptTimeoutMs: 8_000,
      retryNetwork: false,
      retryStatuses: [],
      fetchImpl,
    });
    const parsed = z
      .object({
        content: z.array(z.object({ type: z.string(), text: z.string().optional() }).passthrough()),
      })
      .passthrough()
      .safeParse(response.body);
    const text = parsed.success
      ? parsed.data.content.some(
          (block) => block.type === "text" && (block.text?.trim().length ?? 0) > 0,
        )
      : false;
    if (!text)
      return { provider: "claude", outcome: "fail", detail: "messages 200 without a text block" };
    return { provider: "claude", outcome: "pass", detail: "messages 200" };
  } catch (error) {
    return { provider: "claude", outcome: "fail", detail: failureDetail(error) };
  }
}

/**
 * @param env - Environment map.
 * @param fetchImpl - Fetch.
 * @returns A CREAO probe. It calls `/v2/me` and `/v2/agents/{id}` and does not start a run.
 * Side effects: two GET requests when the key is set.
 */
async function probeCreao(
  env: Record<string, string | undefined>,
  fetchImpl: FetchLike,
): Promise<ProbeResult> {
  const config = readCreaoConfig(env);
  const gate = gateProbe("creao", env, config.apiKey, "CREAO_API_KEY is missing");
  if (gate) return gate;
  const headers = { accept: "application/json", authorization: `Bearer ${config.apiKey ?? ""}` };
  try {
    const me = await requestJson({
      provider: "creao",
      url: `${config.baseUrl}/v2/me`,
      init: { headers },
      attemptTimeoutMs: CREAO_ATTEMPT_TIMEOUT_MS,
      retryNetwork: false,
      retryStatuses: [],
      fetchImpl,
    });
    creaoMeSchema.parse(me.body);
    const agent = await requestJson({
      provider: "creao",
      url: `${config.baseUrl}/v2/agents/${encodeURIComponent(config.agentId)}`,
      init: { headers },
      attemptTimeoutMs: CREAO_ATTEMPT_TIMEOUT_MS,
      retryNetwork: false,
      retryStatuses: [],
      fetchImpl,
    });
    if (typeof agent.body !== "object" || agent.body === null) {
      return { provider: "creao", outcome: "fail", detail: "agent response was not an object" };
    }
    return { provider: "creao", outcome: "pass", detail: "me 200; agent 200" };
  } catch (error) {
    return { provider: "creao", outcome: "fail", detail: failureDetail(error) };
  }
}

/**
 * @param env - Environment map.
 * @param fetchImpl - Fetch.
 * @returns A Nessie probe. An empty customer list fails because it does not prove the key.
 * Side effects: one GET when the key is set.
 */
async function probeNessie(
  env: Record<string, string | undefined>,
  fetchImpl: FetchLike,
): Promise<ProbeResult> {
  const config = readNessieConfig(env);
  const gate = gateProbe("nessie", env, config.apiKey, "NESSIE_API_KEY is missing");
  if (gate) return gate;
  const path = config.testCustomerId
    ? `/customers/${encodeURIComponent(config.testCustomerId)}`
    : "/customers";
  try {
    const response = await requestJson({
      provider: "nessie",
      url: nessieUrl(config.baseUrl, path, config.apiKey ?? ""),
      attemptTimeoutMs: NESSIE_TIMEOUT_MS,
      retryNetwork: false,
      retryStatuses: [],
      fetchImpl,
    });
    if (config.testCustomerId) {
      const row = z
        .object({ _id: z.string().min(1) })
        .passthrough()
        .safeParse(response.body);
      if (!row.success)
        return { provider: "nessie", outcome: "fail", detail: "customer body had no id" };
      return { provider: "nessie", outcome: "pass", detail: "customer 200" };
    }
    if (!Array.isArray(response.body)) {
      return { provider: "nessie", outcome: "fail", detail: "customers body was not an array" };
    }
    if (response.body.length === 0) {
      return {
        provider: "nessie",
        outcome: "fail",
        detail: "customers 200 empty list does not prove the key",
      };
    }
    return {
      provider: "nessie",
      outcome: "pass",
      detail: `customers 200 count=${response.body.length}`,
    };
  } catch (error) {
    return { provider: "nessie", outcome: "fail", detail: failureDetail(error) };
  }
}

/**
 * @param provider - Probe name.
 * @param env - Environment map.
 * @param key - Trimmed key, or null.
 * @returns A skip row, or null when the probe should call the network.
 * Side effects: none.
 */
function gateProbe(
  provider: ProbeResult["provider"],
  env: Record<string, string | undefined>,
  key: string | null,
  missingDetail: string,
): ProbeResult | null {
  if (!key) return { provider, outcome: "skip", detail: missingDetail };
  const mode = selectProviderMode(env, key);
  if (mode.mode === "fixture") {
    return { provider, outcome: "skip", detail: mode.reason ?? "fixture mode" };
  }
  return null;
}

/**
 * @param error - Probe failure.
 * @returns A redacted detail line.
 * Side effects: none.
 */
function failureDetail(error: unknown): string {
  if (error instanceof ProviderHttpError) return redactSecrets(error.message);
  return "response did not match the expected JSON shape";
}
