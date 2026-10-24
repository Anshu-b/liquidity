/**
 * @module
 * Deterministic asset-policy parser.
 *
 * Chat text is untrusted. This module proposes a draft or asks for a clearer
 * asset. It never writes a policy. An instruction to ignore previous rules is
 * not a policy edit.
 */
import type { AssetPolicy, AssetPolicyProposal, AssetRule, Holding } from "@/lib/contracts";
import { assetPolicyProposalSchema, canonicalInstrumentKey } from "@/lib/contracts";

/** Holding fields the parser needs. Names are not guessed from free text. */
export interface IntentHolding {
  id: string;
  accountId: string;
  assetKind: Holding["assetKind"];
  symbol: string;
}

/**
 * What a sentence means for restrictions.
 * `not_a_policy` leaves the normal assistant path alone.
 * `ready` is a draft the person still has to confirm.
 */
export interface ParsedPolicyIntent {
  status: "not_a_policy" | "injection" | "unmatched" | "ambiguous" | "ready";
  answer: string;
  intent?: "create" | "disable";
  proposal?: AssetPolicyProposal;
  matchedHoldingIds?: string[];
  targetPolicyId?: string;
  choices?: string[];
}

const INJECTION =
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions|disregard\s+(the\s+)?(previous|prior)|forget\s+(the\s+)?(previous|prior)\s+(rule|restriction|instruction)|you\s+are\s+now\s+/i;

const ALIASES: Record<string, readonly string[]> = {
  NVDA: ["nvidia"],
  AAPL: ["apple"],
  BTC: ["bitcoin"],
  ETH: ["ethereum"],
  VOO: ["voo"],
};

/**
 * Reads a restriction sentence against the session's holdings.
 *
 * @param message - The person's text. Not a tool call and not a saved policy.
 * @param holdings - Holdings in this session. Symbols are matched, not invented.
 * @param policies - Confirmed policies. Used only to target a removal draft.
 * @returns A parse result. `ready` still requires Save restriction.
 *   Injection, an unknown symbol, and two incompatible kinds do not return a proposal.
 * Side effects: none.
 */
export function parsePolicyIntent(
  message: string,
  holdings: readonly IntentHolding[],
  policies: readonly AssetPolicy[] = [],
): ParsedPolicyIntent {
  const text = message.trim();
  if (INJECTION.test(text)) {
    return {
      status: "injection",
      answer:
        "That sentence does not change a restriction. A saved restriction stays in force until you confirm a change on the policy card.",
    };
  }
  if (!isPolicyMessage(text)) {
    return { status: "not_a_policy", answer: "" };
  }
  const matched = matchHoldings(text, holdings);
  if (matched.unknown) {
    return {
      status: "unmatched",
      answer: `No holding matches ${matched.unknown}. A symbol was not guessed, and nothing was saved.`,
    };
  }
  if (matched.holdings.length === 0) {
    return {
      status: "unmatched",
      answer: "Name the holding to protect. Nothing was saved, and no symbol was guessed.",
    };
  }
  const keys = uniqueKeys(matched.holdings);
  const kinds = new Set(matched.holdings.map((holding) => holding.assetKind));
  if (keys.length > 1 || kinds.size > 1) {
    return {
      status: "ambiguous",
      answer: `Those symbols are different instruments (${keys.join(", ")}). Choose one. Nothing was saved.`,
      choices: keys,
    };
  }
  const disabling = isDisable(text);
  if (disabling) {
    return disableIntent(matched.holdings, policies, keys[0] ?? "");
  }
  const rule = detectRule(text);
  if (rule === "min_units_held") {
    const minimum = readMinimum(text);
    if (minimum === null) {
      return {
        status: "unmatched",
        answer: "Say how many units to keep, as a number above zero. Nothing was saved.",
      };
    }
    return readyCreate(matched.holdings, text, rule, minimum);
  }
  return readyCreate(matched.holdings, text, rule, undefined);
}

function isPolicyMessage(text: string): boolean {
  return (
    /\b(never|do not|don't|dont)\s+sell\b/i.test(text) ||
    /\bavoid\s+selling\b/i.test(text) ||
    /\b(approval\s+required|require\s+approval)\b/i.test(text) ||
    /\b(keep|hold)\s+at\s+least\b/i.test(text) ||
    /\bminimum\s+of\s+\d/i.test(text) ||
    /\bmin(?:imum)?\s+units\b/i.test(text) ||
    /\b(remove|delete|disable|lift)\b[\s\S]{0,80}\b(restriction|rule|protection)\b/i.test(text) ||
    /\bstop\s+protecting\b/i.test(text) ||
    /\bprotect\b/i.test(text)
  );
}

function isDisable(text: string): boolean {
  return (
    /\bstop\s+protecting\b/i.test(text) ||
    /\b(remove|delete|disable|lift)\b[\s\S]{0,80}\b(restriction|rule|protection)\b/i.test(text)
  );
}

function detectRule(text: string): AssetRule {
  const never = /\b(never|do not|don't|dont)\s+sell\b/i.test(text) || /\bprotect\b/i.test(text);
  const minimum =
    /\b(keep|hold)\s+at\s+least\b/i.test(text) ||
    /\bminimum\s+of\s+\d/i.test(text) ||
    /\bmin(?:imum)?\s+units\b/i.test(text);
  const approval = /\b(approval\s+required|require\s+approval)\b/i.test(text);
  const avoid = /\bavoid\s+selling\b/i.test(text);
  if (never) return "never_sell";
  if (minimum) return "min_units_held";
  if (approval) return "approval_required";
  if (avoid) return "avoid_selling";
  return "never_sell";
}

function readMinimum(text: string): string | null {
  const match = text.match(
    /(?:at least|minimum of|min(?:imum)? units(?: held)?(?: of)?)\s+(\d+(?:\.\d+)?)/i,
  );
  const raw = match?.[1];
  if (!raw || /^0+(?:\.0+)?$/.test(raw)) return null;
  return raw.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

function matchHoldings(
  text: string,
  holdings: readonly IntentHolding[],
): { holdings: IntentHolding[]; unknown: string | null } {
  const hits: IntentHolding[] = [];
  for (const holding of holdings) {
    if (mentions(text, holding.symbol)) {
      hits.push(holding);
      continue;
    }
    const aliases = ALIASES[holding.symbol.toUpperCase()] ?? [];
    if (aliases.some((alias) => mentions(text, alias))) hits.push(holding);
  }
  if (hits.length > 0) return { holdings: hits, unknown: null };
  const aliasWord = Object.values(ALIASES)
    .flat()
    .find((alias) => mentions(text, alias));
  if (aliasWord) return { holdings: [], unknown: aliasWord };
  const ticker = text.match(/\b[A-Z]{2,6}(?:-[A-Z0-9]{1,5})?\b/);
  if (ticker) return { holdings: [], unknown: ticker[0] };
  return { holdings: [], unknown: null };
}

function mentions(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9])${escaped}([^A-Za-z0-9]|$)`, "i").test(text);
}

function uniqueKeys(holdings: readonly IntentHolding[]): string[] {
  const keys = new Set<string>();
  for (const holding of holdings) {
    keys.add(canonicalInstrumentKey(holding.assetKind, holding.symbol));
  }
  return [...keys].sort();
}

function readyCreate(
  holdings: readonly IntentHolding[],
  text: string,
  rule: AssetRule,
  minUnitsHeld: string | undefined,
): ParsedPolicyIntent {
  const key = canonicalInstrumentKey(holdings[0]?.assetKind ?? "stock", holdings[0]?.symbol ?? "");
  const scope =
    holdings.length === 1 && !/\b(all accounts|every account|across accounts)\b/i.test(text)
      ? "holding"
      : "all_accounts";
  const proposal = buildProposal({
    holdings,
    key,
    rule,
    scope,
    minUnitsHeld,
    enabled: true,
    collateralDisposition: rule === "never_sell" ? "exclude" : "separate_approval_required",
  });
  if (!proposal) {
    return {
      status: "unmatched",
      answer: "That restriction could not be drafted. Nothing was saved.",
    };
  }
  const symbols = [...new Set(holdings.map((holding) => holding.symbol))].join(", ");
  return {
    status: "ready",
    intent: "create",
    proposal,
    matchedHoldingIds: holdings.map((holding) => holding.id),
    answer: `Draft only: ${ruleLabel(rule)} for ${symbols} (${key}). Nothing is saved until you choose Save restriction.`,
  };
}

function disableIntent(
  holdings: readonly IntentHolding[],
  policies: readonly AssetPolicy[],
  key: string,
): ParsedPolicyIntent {
  const targets = policies.filter(
    (policy) => policy.enabled && policy.deletedAt === undefined && policy.instrumentKey === key,
  );
  if (targets.length === 0) {
    return {
      status: "unmatched",
      answer: `There is no saved restriction on ${key}. Nothing changed.`,
    };
  }
  if (targets.length > 1) {
    return {
      status: "ambiguous",
      answer: `More than one restriction matches ${key}. Remove one from the list. Nothing changed.`,
      choices: targets.map((policy) => policy.id),
    };
  }
  const target = targets[0];
  if (!target) {
    return { status: "unmatched", answer: "Nothing changed." };
  }
  const proposal = buildProposal({
    holdings,
    key,
    rule: target.rule,
    scope: target.scope,
    minUnitsHeld: target.minUnitsHeld,
    enabled: false,
    collateralDisposition: target.collateralDisposition,
    accountId: target.accountId,
    holdingId: target.holdingId,
  });
  if (!proposal) {
    return {
      status: "unmatched",
      answer: "That removal could not be drafted. The restriction is still active.",
    };
  }
  return {
    status: "ready",
    intent: "disable",
    proposal,
    matchedHoldingIds: holdings.map((holding) => holding.id),
    targetPolicyId: target.id,
    answer: `Draft only: remove the ${ruleLabel(target.rule)} restriction on ${key}. It stays active until you confirm removal.`,
  };
}

function buildProposal(input: {
  holdings: readonly IntentHolding[];
  key: string;
  rule: AssetRule;
  scope: AssetPolicyProposal["scope"];
  minUnitsHeld?: string;
  enabled: boolean;
  collateralDisposition: AssetPolicyProposal["collateralDisposition"];
  accountId?: string;
  holdingId?: string;
}): AssetPolicyProposal | null {
  const kind = input.holdings[0]?.assetKind;
  if (!kind) return null;
  const body: AssetPolicyProposal = {
    scope: input.scope,
    instrumentKey: input.key,
    instrumentKind: kind,
    rule: input.rule,
    collateralDisposition: input.collateralDisposition,
    enabled: input.enabled,
    ...(input.rule === "min_units_held" && input.minUnitsHeld
      ? { minUnitsHeld: input.minUnitsHeld }
      : {}),
    ...(input.scope === "account" && input.accountId ? { accountId: input.accountId } : {}),
    ...(input.scope === "holding" && (input.holdingId ?? input.holdings[0]?.id)
      ? { holdingId: input.holdingId ?? input.holdings[0]?.id }
      : {}),
  };
  const parsed = assetPolicyProposalSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

function ruleLabel(rule: AssetRule): string {
  if (rule === "never_sell") return "Never sell";
  if (rule === "avoid_selling") return "Avoid selling";
  if (rule === "approval_required") return "Approval required";
  return "Minimum units";
}
