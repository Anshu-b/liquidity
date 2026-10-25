/**
 * @module
 * Sentences for policy and sale codes.
 *
 * The engine returns stable codes. The screen shows a sentence. A fixture is
 * never described as a live quote.
 */

const SENTENCES: Record<string, string> = {
  POLICY_ASSET_PROTECTED:
    "This holding is protected, so a modeled sale of it was refused. Nothing was traded.",
  POLICY_MIN_HOLDING: "That sale would leave fewer units than the minimum you saved.",
  POLICY_CONFIRMATION_REQUIRED: "Changing this restriction needs a confirmation. It was not saved.",
  POLICY_AMBIGUOUS_ASSET:
    "That name matches more than one holding, or none. Choose the holding in the list.",
  POLICY_AVOID_SELLING:
    "This bundle uses a holding you asked to avoid selling. The preference was not satisfied.",
  POLICY_APPROVAL_REQUIRED:
    "This holding can be proposed and still needs approval. No order is submitted.",
  SALES_NOT_ALLOWED: "This plan does not sell investments.",
  PLEDGED_NO_BREAKDOWN:
    "This holding is pledged and the pledged units are not broken out, so it is left out.",
  PLEDGED_UNITS_RESERVED: "The pledged units stay reserved, so nothing remains to model.",
  NO_USABLE_PRICE: "No usable price was supplied, so this holding is left out.",
  SETTLEMENT_AFTER_DEADLINE: "Settlement would land after the cash is needed.",
  COLLATERAL_SHORTFALL: "After this modeled sale the line would not cover its balance.",
  STALE_VERSION: "The session changed. Try again against the latest snapshot.",
  STALE_SNAPSHOT: "The session changed. Try again against the latest snapshot.",
  FORBIDDEN: "That action is not allowed from this screen.",
  RATE_LIMITED: "Assistant unavailable. Protect and Avoid selling still draft a restriction.",
  PROVIDER_FAILED: "Assistant unavailable. Protect and Avoid selling still draft a restriction.",
  PROVIDER_UNAVAILABLE:
    "Assistant unavailable. Protect and Avoid selling still draft a restriction.",
  MARKET_DATA_STALE: "The price is stale. This screen does not invent a fresh quote.",
  MARKET_DATA_UNAVAILABLE: "No price was returned. This screen does not invent one.",
  LIQUIDATION_INSUFFICIENT_FUNDS:
    "No eligible holding covers the need. The gap stays unfunded, and nothing was traded.",
  INVALID_INPUT: "That request could not be read. Choose a holding and try again.",
  UNAUTHENTICATED: "The demo session expired. Reload the page and try again.",
};

/**
 * Panel badge for a whole comparison.
 *
 * @param provenance - `live` only when the response says so. Null stays fixture.
 * @returns `Live quotes` or `Fixture marks`.
 * Side effects: none.
 */
export function provenancePanelLabel(provenance: "fixture" | "live" | null): string {
  return provenance === "live" ? "Live quotes" : "Fixture marks";
}

/**
 * Sentence for one engine or API code.
 *
 * @param code - Stable code such as `POLICY_ASSET_PROTECTED`.
 * @returns The sentence, or null when the code is not in the map.
 * Side effects: none.
 */
export function policyErrorCopy(code: string): string | null {
  return SENTENCES[code] ?? null;
}

/**
 * Replaces a raw code, or a message that contains one, with its sentence.
 *
 * @param text - A notice, a reason code, or a server message.
 * @returns A sentence a person can read. Unknown text is returned unchanged.
 * Side effects: none.
 */
export function humanizeEngineText(text: string): string {
  const direct = SENTENCES[text];
  if (direct) return direct;
  for (const code of Object.keys(SENTENCES)) {
    if (text.includes(code)) return SENTENCES[code] ?? text;
  }
  return text;
}

/** Price status on a holding badge. */
export type PriceBadgeStatus = "scenario" | "stale" | "unavailable";

/**
 * Badge text that names fixture or live in words.
 *
 * @param provenance - `fixture` or `live`. Anything else is treated as fixture.
 * @param status - Whether the mark is current, stale, or missing.
 * @returns The badge label. A fixture is never called live.
 * Side effects: none.
 */
export function provenancePriceLabel(
  provenance: "fixture" | "live",
  status: PriceBadgeStatus,
): string {
  if (provenance === "live") {
    if (status === "unavailable") return "Live price unavailable";
    if (status === "stale") return "Stale live quote";
    return "Live quote";
  }
  if (status === "unavailable") return "Fixture price unavailable";
  if (status === "stale") return "Stale fixture mark";
  return "Fixture mark";
}
