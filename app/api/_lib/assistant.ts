/**
 * @module
 * `POST /api/assistant` implementation.
 *
 * Evidence is `explanationFacts` from the finance engine. The answer string is
 * copied through. It is never parsed into a `FundingPlan`.
 */
import {
  FUNDING_RANKING_POLICY,
  cents,
  type AssetPolicyDraftResponse,
  type AssistantResponse,
  type DailyForecast,
  type FundingPlan,
} from "@/lib/contracts";
import { explanationFacts } from "@/lib/finance";
import type { ExplanationContext } from "@/lib/finance/explain";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";
import type { ClaudeAdapter } from "@/lib/contracts";
import { getAdapters } from "@/app/api/_lib/adapters";
import { assetPoliciesEnabled, policyDraftExpiresAt } from "@/lib/policies/feature";
import { parsePolicyIntent } from "@/lib/policies/intent";

/**
 * Explains the stored plan.
 *
 * @param input.gateway - Convex gateway.
 * @param input.session - Cookie session. The persona is not taken from the body.
 * @param input.message - The person's question. Not a tool call.
 * @param input.planId - Optional plan id. A mismatch with the stored plan is refused.
 * @param input.expectedSnapshotVersion - Counter the screen last saw.
 * @param input.httpRequestId - Id stored on the provider-run row. Not a key.
 * @param input.claude - Adapter. Defaults to the process instance.
 * @returns The assistant body, including adapter `requestId` and provenance.
 * @throws GatewayCallError `STALE_VERSION` when the counter moved.
 * @throws GatewayCallError `INVALID_INPUT` when `planId` is not the stored plan.
 * Side effects: one Claude `explain`, and a provider-run row. `completed` is
 * written only when provenance is `live` and `modelStatus` is `completed`.
 */
export async function explainStoredPlan(input: {
  gateway: ConvexGateway;
  session: GatewaySession;
  message: string;
  planId?: string;
  expectedSnapshotVersion: number;
  httpRequestId: string;
  claude?: ClaudeAdapter;
}): Promise<AssistantResponse> {
  const workspace = await input.gateway.getWorkspace(input.session);
  if (workspace.snapshot.snapshotVersion !== input.expectedSnapshotVersion) {
    throw new GatewayCallError("STALE_VERSION", "Snapshot version is stale.");
  }
  const plan = workspace.snapshot.currentPlan;
  if (input.planId && plan?.id !== input.planId) {
    throw new GatewayCallError("INVALID_INPUT", "That plan is not the stored plan.");
  }
  const policyReply = await policyReplyFor(
    input,
    workspace.snapshot.holdings,
    workspace.snapshot.assetPolicies ?? [],
  );
  if (policyReply) return policyReply;
  const facts = plan
    ? factsFor(plan, workspace.snapshot.forecast)
    : ["No stored plan is available to explain."];
  const claude = input.claude ?? getAdapters().claude;
  const started = await input.gateway.startProviderRun(input.session, {
    provider: "claude",
    operation: "explain",
    requestId: input.httpRequestId,
  });
  if (!started.ok) throw new GatewayCallError(started.code, started.message);
  const result = await claude.explain({
    message: input.message,
    ...(plan ? { planId: plan.id } : {}),
    evidenceRefs: facts,
  });
  const liveCompletion = result.provenance === "live" && result.modelStatus === "completed";
  const finished = await input.gateway.finishProviderRun(
    input.session,
    liveCompletion
      ? {
          providerRunId: started.providerRunId,
          status: "completed",
          externalReference: result.requestId.slice(0, 200),
        }
      : {
          providerRunId: started.providerRunId,
          status: result.modelStatus === "timed_out" ? "timed_out" : "failed",
          errorCode: result.modelStatus === "timed_out" ? "TIMED_OUT" : "FIXTURE_NOT_COMPLETED",
        },
  );
  if (!finished.ok) throw new GatewayCallError(finished.code, finished.message);
  return {
    answer: result.answer,
    evidenceRefs: result.evidenceRefs,
    modelStatus: result.modelStatus,
    requestId: result.requestId,
    provenance: result.provenance,
    ...(result.fallbackReason ? { fallbackReason: result.fallbackReason } : {}),
  };
}

async function policyReplyFor(
  input: {
    gateway: ConvexGateway;
    session: GatewaySession;
    message: string;
    expectedSnapshotVersion: number;
    httpRequestId: string;
  },
  holdings: Parameters<typeof parsePolicyIntent>[1],
  policies: Parameters<typeof parsePolicyIntent>[2],
): Promise<AssistantResponse | null> {
  const parsed = parsePolicyIntent(input.message, holdings, policies);
  if (parsed.status === "not_a_policy") return null;
  let policyDraft: AssetPolicyDraftResponse | undefined;
  if (parsed.status === "ready" && parsed.proposal && parsed.intent && assetPoliciesEnabled()) {
    const created = await input.gateway.createAssetPolicyDraft(input.session, {
      expectedSnapshotVersion: input.expectedSnapshotVersion,
      intent: parsed.intent,
      proposedPolicy: parsed.proposal,
      matchedHoldingIds: parsed.matchedHoldingIds ?? [],
      exactUserText: input.message.slice(0, 4_000),
      expiresAt: policyDraftExpiresAt(Date.now()),
      ...(parsed.targetPolicyId ? { targetPolicyId: parsed.targetPolicyId } : {}),
    });
    if (!created.ok) throw new GatewayCallError(created.code, created.message);
    policyDraft = {
      draftId: created.draft.id,
      proposedPolicy: created.draft.proposedPolicy,
      matchedHoldingIds: created.draft.matchedHoldingIds,
      expiresAt: created.draft.expiresAt,
      exactUserText: created.draft.exactUserText,
    };
  }
  const answer =
    parsed.status === "ready" && !assetPoliciesEnabled()
      ? "Asset restrictions are turned off for this process. Nothing was drafted."
      : parsed.answer;
  return {
    answer,
    evidenceRefs: policyDraft ? [`draft:${policyDraft.draftId}`] : [],
    modelStatus: "completed",
    requestId: input.httpRequestId,
    provenance: "fixture",
    fallbackReason: "The restriction sentence was not sent to the model.",
    ...(policyDraft ? { policyDraft } : {}),
  };
}

function factsFor(plan: FundingPlan, forecast: DailyForecast[]): string[] {
  return explanationFacts(
    {
      plan,
      candidates: [],
      forecast,
      excludedInstruments: [],
      rankingPolicy: [...FUNDING_RANKING_POLICY],
    },
    safeContext(plan),
  );
}

function safeContext(plan: FundingPlan): ExplanationContext {
  const token = plan.explanationFacts.find((fact) => fact.startsWith("safe_to_spend_cents="));
  if (!token) return {};
  const amount = Number(token.slice("safe_to_spend_cents=".length));
  if (!Number.isSafeInteger(amount)) return {};
  return {
    safeToSpend: {
      status: "computed",
      amountCents: cents(amount),
      reasons: [],
    },
  };
}
