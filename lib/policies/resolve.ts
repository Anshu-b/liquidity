/**
 * @module
 * Turns a draft request into a validated proposal.
 *
 * Structured fields win over the sentence. The sentence is still stored as
 * `exactUserText`. Neither path writes a policy.
 */
import type {
  AssetPolicy,
  AssetPolicyProposal,
  CreateAssetPolicyDraftRequest,
  Holding,
  PolicyDraftIntent,
} from "@/lib/contracts";
import { assetPolicyProposalSchema, canonicalInstrumentKey } from "@/lib/contracts";
import { parsePolicyIntent, type IntentHolding } from "@/lib/policies/intent";

/** A refusal that writes nothing. */
type DraftFailure = {
  ok: false;
  code: "INVALID_INPUT" | "POLICY_AMBIGUOUS_ASSET";
  message: string;
};

/** A proposal the confirm route can store, or a refusal that writes nothing. */
export type DraftResolution =
  | {
      ok: true;
      intent: PolicyDraftIntent;
      proposal: AssetPolicyProposal;
      matchedHoldingIds: string[];
      exactUserText: string;
      targetPolicyId?: string;
    }
  | DraftFailure;

/**
 * Resolves a manual or chat draft against the session holdings.
 *
 * @param request - Body already checked by `createAssetPolicyDraftRequestSchema`.
 * @param holdings - Holdings in this session. An unknown symbol is not invented.
 * @param policies - Confirmed policies, used when the intent is disable or update.
 * @returns The proposal, or a refusal code. Does not persist.
 * Side effects: none.
 */
export function resolveDraft(
  request: CreateAssetPolicyDraftRequest,
  holdings: readonly Holding[],
  policies: readonly AssetPolicy[],
): DraftResolution {
  const rows = holdings.map(toIntent);
  if (hasStructure(request)) return resolveStructured(request, rows, policies);
  const parsed = parsePolicyIntent(request.exactUserText, rows, policies);
  if (parsed.status === "injection") {
    return {
      ok: false,
      code: "INVALID_INPUT",
      message: "That sentence does not change a restriction.",
    };
  }
  if (parsed.status === "ambiguous") {
    return {
      ok: false,
      code: "POLICY_AMBIGUOUS_ASSET",
      message: parsed.answer,
    };
  }
  if (parsed.status !== "ready" || !parsed.proposal || !parsed.intent) {
    return {
      ok: false,
      code: "INVALID_INPUT",
      message: parsed.answer || "Name the holding and the restriction. Nothing was saved.",
    };
  }
  return {
    ok: true,
    intent: parsed.intent,
    proposal: parsed.proposal,
    matchedHoldingIds: parsed.matchedHoldingIds ?? [],
    exactUserText: request.exactUserText,
    ...(parsed.targetPolicyId ? { targetPolicyId: parsed.targetPolicyId } : {}),
  };
}

function hasStructure(request: CreateAssetPolicyDraftRequest): boolean {
  return (
    request.rule !== undefined ||
    request.holdingId !== undefined ||
    request.instrumentKey !== undefined ||
    request.symbol !== undefined
  );
}

function resolveStructured(
  request: CreateAssetPolicyDraftRequest,
  holdings: readonly IntentHolding[],
  policies: readonly AssetPolicy[],
): DraftResolution {
  const selected = selectHoldings(request, holdings);
  if (!selected.ok) return selected;
  const kindSet = new Set(selected.rows.map((row) => row.assetKind));
  const keySet = new Set(
    selected.rows.map((row) => canonicalInstrumentKey(row.assetKind, row.symbol)),
  );
  if (kindSet.size !== 1 || keySet.size !== 1) {
    return {
      ok: false,
      code: "POLICY_AMBIGUOUS_ASSET",
      message: "That symbol matches more than one instrument. Choose a holding. Nothing was saved.",
    };
  }
  const key = [...keySet][0];
  const kind = [...kindSet][0];
  if (!key || !kind) {
    return { ok: false, code: "INVALID_INPUT", message: "That holding is not in this session." };
  }
  if (request.instrumentKey && request.instrumentKey !== key) {
    return {
      ok: false,
      code: "POLICY_AMBIGUOUS_ASSET",
      message: "The instrument key does not match the holding. Nothing was saved.",
    };
  }
  if (request.intent === "disable" || request.intent === "update") {
    return resolveExisting(request, selected.rows, policies, key, kind);
  }
  if (!request.rule) {
    return { ok: false, code: "INVALID_INPUT", message: "A new restriction needs a rule." };
  }
  const scope = request.scope ?? (selected.rows.length === 1 ? "holding" : "all_accounts");
  const proposal = proposalFrom(request, selected.rows, key, kind, scope, true, request.rule);
  if (!proposal.ok) return proposal;
  return {
    ok: true,
    intent: "create",
    proposal: proposal.proposal,
    matchedHoldingIds: selected.rows.map((row) => row.id),
    exactUserText: request.exactUserText,
  };
}

function resolveExisting(
  request: CreateAssetPolicyDraftRequest,
  holdings: readonly IntentHolding[],
  policies: readonly AssetPolicy[],
  key: string,
  kind: IntentHolding["assetKind"],
): DraftResolution {
  if (!request.policyId) {
    return { ok: false, code: "INVALID_INPUT", message: "Updating a restriction needs its id." };
  }
  const current = policies.find((policy) => policy.id === request.policyId);
  if (!current || current.deletedAt !== undefined) {
    return { ok: false, code: "INVALID_INPUT", message: "That restriction is not active." };
  }
  const rule = request.rule ?? current.rule;
  const enabled = request.intent === "disable" ? false : current.enabled;
  const scope = request.scope ?? current.scope;
  const proposal = proposalFrom(request, holdings, key, kind, scope, enabled, rule, current);
  if (!proposal.ok) return proposal;
  return {
    ok: true,
    intent: request.intent,
    proposal: proposal.proposal,
    matchedHoldingIds: holdings.map((row) => row.id),
    exactUserText: request.exactUserText,
    targetPolicyId: current.id,
  };
}

function proposalFrom(
  request: CreateAssetPolicyDraftRequest,
  holdings: readonly IntentHolding[],
  key: string,
  kind: IntentHolding["assetKind"],
  scope: AssetPolicyProposal["scope"],
  enabled: boolean,
  rule: AssetPolicyProposal["rule"],
  current?: AssetPolicy,
): { ok: true; proposal: AssetPolicyProposal } | DraftFailure {
  const minUnitsHeld = request.minUnitsHeld ?? current?.minUnitsHeld;
  const collateral =
    request.collateralDisposition ??
    current?.collateralDisposition ??
    (rule === "never_sell" ? "exclude" : "separate_approval_required");
  const accountId = request.accountId ?? current?.accountId ?? holdings[0]?.accountId;
  const holdingId = request.holdingId ?? current?.holdingId ?? holdings[0]?.id;
  const body: AssetPolicyProposal = {
    scope,
    instrumentKey: key,
    instrumentKind: request.instrumentKind ?? kind,
    rule,
    collateralDisposition: collateral,
    enabled,
    ...(rule === "min_units_held" && minUnitsHeld ? { minUnitsHeld } : {}),
    ...(scope === "account" && accountId ? { accountId } : {}),
    ...(scope === "holding" && holdingId ? { holdingId } : {}),
  };
  const parsed = assetPolicyProposalSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, code: "INVALID_INPUT", message: "The restriction is not valid." };
  }
  return { ok: true, proposal: parsed.data };
}

function selectHoldings(
  request: CreateAssetPolicyDraftRequest,
  holdings: readonly IntentHolding[],
): { ok: true; rows: IntentHolding[] } | DraftFailure {
  if (request.holdingId) {
    const row = holdings.find((holding) => holding.id === request.holdingId);
    if (!row) {
      return { ok: false, code: "INVALID_INPUT", message: "That holding is not in this session." };
    }
    return { ok: true, rows: [row] };
  }
  const symbol = request.symbol?.trim().toUpperCase();
  const rows = holdings.filter((holding) => {
    if (request.instrumentKey) {
      return canonicalInstrumentKey(holding.assetKind, holding.symbol) === request.instrumentKey;
    }
    if (!symbol) return false;
    return holding.symbol.toUpperCase() === symbol;
  });
  if (rows.length === 0) {
    return {
      ok: false,
      code: "INVALID_INPUT",
      message: "That holding is not in this session. A symbol was not guessed.",
    };
  }
  return { ok: true, rows };
}

function toIntent(holding: Holding): IntentHolding {
  return {
    id: holding.id,
    accountId: holding.accountId,
    assetKind: holding.assetKind,
    symbol: holding.symbol,
  };
}
