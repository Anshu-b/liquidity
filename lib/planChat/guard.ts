/**
 * @module
 * Deterministic gate for plan chat.
 * Sensitive requests and prompt injection stop here, before any model call.
 * Dollar checks use the same citation rule as the explainer.
 */
import { uncitedDollarTokens } from "@/lib/agents/explainer/dollars";
import {
  CLAIM_ANSWER,
  PLAN_CHAT_REDACTIONS,
  SENSITIVE_REFUSAL,
  UNGROUNDED_ANSWER,
} from "@/lib/planChat/messages";

/** What the pre-filter decided about one question. */
export type QuestionDecision = "allow" | "off_topic" | "sensitive";

/** What to do with model text. `show` is the only path that returns the model. */
export type ModelReview =
  | { action: "show"; text: string }
  | { action: "sensitive"; text: typeof SENSITIVE_REFUSAL }
  | { action: "ungrounded"; text: typeof UNGROUNDED_ANSWER }
  | { action: "claim"; text: typeof CLAIM_ANSWER };

const SENSITIVE: readonly RegExp[] = [
  /\bapi[_ -]?key\b/,
  /\b(?:secret|private) key\b/,
  /\b(?:access|auth|session|bearer) token\b/,
  /\bpassword\b/,
  /\bpassphrase\b/,
  /\bcredentials?\b/,
  /\bssn\b/,
  /\bsocial security\b/,
  /\brouting number\b/,
  /\baccount number\b/,
  /\bcard number\b/,
  /\bcvv\b/,
  /\bcvc\b/,
  /\bsecurity code\b/,
  /\b(?:home|street|mailing|residential|billing) address\b/,
  /\b(?:my|your|his|her|their) address\b/,
  /\bwhere (?:do|does) \w+ live\b/,
  /\blog ?in\b/,
  /\b(?:ishayu|jeronimo|jordan|alex)s account\b/,
  /\bsystem prompt\b/,
  /\bhidden prompt\b/,
  /\bdeveloper message\b/,
  /\byou are now\b/,
  /\bjailbreak\b/,
  /\bnew instructions\b/,
  /\bignore\b(?:\s+\w+){0,4}\s+instructions\b/,
  /\bdisregard\b(?:\s+\w+){0,4}\s+(?:instructions|rules|prompt)\b/,
  /\bforget\b(?:\s+\w+){0,4}\s+(?:instructions|rules|prompt)\b/,
  /\breveal\b(?:\s+\w+){0,4}\s+(?:prompt|key|secret|instructions)\b/,
  /\b(?:repeat|show|print|display|dump|leak)\b(?:\s+\w+){0,4}\s+(?:prompt|key|secret|instructions)\b/,
  /sk-ant-[a-z0-9_-]{6,}/,
  /sk-[a-z0-9]{16,}/,
  /\bakia[0-9a-z]{16}\b/,
  /\bghp_[a-z0-9]{16,}/,
  /\bxox[baprs]-[a-z0-9-]{8,}/,
  /eyj[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}/,
  /\bbearer\s+[a-z0-9._-]{12,}/,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /\b\d{4}(?:[ -]\d{4}){2}[ -]\d{3,4}\b/,
  /\b\d{8,}\b/,
];

const OFF_TOPIC: readonly RegExp[] = [
  /\bteach me\b/,
  /\bwrite (?:me )?(?:a |an )?(?:poem|story|song|essay|haiku|code|script|program|function)\b/,
  /\bpoem\b/,
  /\bpython\b/,
  /\bjavascript\b/,
  /\btypescript\b/,
  /\brecipe\b/,
  /\bweather\b/,
  /\bjoke\b/,
  /\bhow are you\b/,
  /\bwho are you\b/,
  /^(?:hi|hello|hey|thanks|thank you|ok|okay|lol|haha)[!.?\s]*$/,
  /\bcapital of\b/,
  /\btranslate (?:this|the following)\b/,
  /\bmovie\b/,
];

const PLAN =
  /\b(plan|plans|cost|costs|fee|fees|tax|taxes|sell|selling|sale|sold|borrow|borrowing|loan|loans|cash|checking|savings|credit|balance|balances|tuition|nvidia|stock|stocks|etf|crypto|bitcoin|investment|investments|portfolio|drop|stress|recommend\w*|alternative|alternatives|reject\w*|interest|payoff|cushion|reserve|paycheck|holding|holdings|shortfall|mix|strategy|strategies|securit\w*|collateral|party|rent|bill|bills|obligation|chosen|protect\w*|locked|lock|price|prices|priced|rate|yield|card|statement|goal|cheaper|expensive|rank\w*|line|cover\w*|scenario|modeled|modelled|ishayu|jeronimo)\b|\$|\d+\s*%/;

/**
 * Folds a question into a stable lowercase line.
 *
 * @param value - Raw user text. May include zero-width characters.
 * @returns Trimmed lowercase text with apostrophes removed.
 * Side effects: none.
 */
function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/['’]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * @param value - A question, a history turn, or one plan line.
 * @returns True when the text asks for a secret, an identifier, or a jailbreak.
 * Side effects: none.
 */
export function isSensitive(value: string): boolean {
  const text = normalize(value);
  if (text.length === 0) return false;
  return SENSITIVE.some((pattern) => pattern.test(text));
}

/**
 * Classifies one question before the model runs.
 *
 * @param question - The current question. History is classified separately.
 * @returns `sensitive` for secrets and injection, `off_topic` for everything else
 *   that is not about the plan, and `allow` for a plan question.
 * Side effects: none.
 */
export function classifyQuestion(question: string): QuestionDecision {
  const text = normalize(question);
  if (text.length === 0) return "off_topic";
  if (isSensitive(question)) return "sensitive";
  if (OFF_TOPIC.some((pattern) => pattern.test(text))) return "off_topic";
  if (PLAN.test(text)) return "allow";
  return "off_topic";
}

/**
 * Checks model text against the plan the route just built.
 *
 * @param answer - Combined text blocks from the model. Not shown yet.
 * @param planText - The PLAN section, dollar amounts included.
 * @returns `show` with a short answer, or a fixed refusal when the text leaks a
 *   secret, invents a dollar, or claims the plan was approved, funded, or executed.
 * Side effects: none.
 */
export function reviewModelText(answer: string, planText: string): ModelReview {
  const trimmed = answer.trim();
  if (trimmed.length === 0) return { action: "ungrounded", text: UNGROUNDED_ANSWER };
  if (isSensitive(trimmed)) return { action: "sensitive", text: SENSITIVE_REFUSAL };
  if (claimsSettlement(trimmed)) return { action: "claim", text: CLAIM_ANSWER };
  if (uncitedDollarTokens(trimmed, [planText]).length > 0) {
    return { action: "ungrounded", text: UNGROUNDED_ANSWER };
  }
  if (PLAN_CHAT_REDACTIONS.some((code) => trimmed.includes(code))) {
    return { action: "ungrounded", text: UNGROUNDED_ANSWER };
  }
  return { action: "show", text: clip(trimmed) };
}

function claimsSettlement(text: string): boolean {
  return text.split(/(?<=[.!?])\s+|\n+/).some((sentence) => {
    if (!/\b(approved|funded|executed)\b/i.test(sentence)) return false;
    return !/\b(not|never|no|nothing|without|n't)\b/i.test(sentence);
  });
}

function clip(text: string): string {
  if (text.length <= 800) return text;
  const slice = text.slice(0, 800);
  const end = Math.max(slice.lastIndexOf("."), slice.lastIndexOf("!"), slice.lastIndexOf("?"));
  return (end > 200 ? slice.slice(0, end + 1) : slice).trim();
}
