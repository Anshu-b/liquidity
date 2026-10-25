/**
 * Universal purchase extraction.
 * JSON-LD, then visible labels, then a click or a typed amount. Nothing here
 * reads form values or sends the page to a model.
 */
import { purchaseDraftSchema, type PurchaseDraft } from "../../../lib/contracts/extension";
import { nearestCustomerPrice } from "./blocks";
import { clickedTokenIsInstallment, isFormControl, readDomPrices } from "./dom";
import { jsonLdCandidates, readJsonLd } from "./jsonld";
import { findMoneyTokens } from "./money";
import {
  merchantFromOrigin,
  originOfPage,
  sanitizeProductText,
  scenarioToday,
  titleFromDocument,
} from "./sanitize";
import { centsFromPriceBlock, readStructuredPrices } from "./structured";
import type { ExtractionOutcome, PriceCandidate } from "./types";

export type { ExtractionOutcome, PriceCandidate } from "./types";

/**
 * Builds a reviewed draft from a page.
 *
 * @param document - The shopping document. Form control values are not read.
 * @param pageUrl - Tab URL. Only the origin is kept.
 * @param now - Clock for `intendedPurchaseOn`. The day is UTC.
 * @returns A draft when one USD amount is grounded, otherwise null plus warnings. Never throws for bad HTML.
 * Side effects: none.
 */
export function extractPurchase(
  document: Document,
  pageUrl: string,
  now: Date = new Date(),
): ExtractionOutcome {
  const origin = originOfPage(pageUrl);
  const warnings: string[] = [];
  const json = readJsonLd(document);
  warnings.push(...json.warnings);
  const structured = readStructuredPrices(document);
  const dom = readDomPrices(document);
  let candidates = [...jsonLdCandidates(json.offers), ...structured.candidates, ...dom.candidates];
  candidates = demoteListPrice(candidates);
  const unsupportedCurrencies = unique(
    candidates
      .filter((candidate) => candidate.currency !== "USD")
      .map((candidate) => candidate.currency),
  );
  if (!origin) {
    warnings.push("This page URL cannot be used. Enter the merchant and amount.");
    return empty(
      document,
      origin,
      candidates,
      warnings,
      unsupportedCurrencies,
      dom.skippedSensitiveFields,
    );
  }
  if (dom.skippedSensitiveFields > 0) {
    warnings.push("Payment, login, and address fields on this page were ignored.");
  }
  const eligible = candidates.filter(
    (candidate) =>
      candidate.currency === "USD" &&
      !candidate.installment &&
      !candidate.crossedOut &&
      candidate.score >= 12,
  );
  const sawInstallment = candidates.some((candidate) => candidate.installment);
  if (unsupportedCurrencies.length > 0 && eligible.length > 0) {
    warnings.push("Prices use more than one currency. Enter the amount in USD.");
    return empty(
      document,
      origin,
      candidates,
      warnings,
      unsupportedCurrencies,
      dom.skippedSensitiveFields,
    );
  }
  if (eligible.length === 0) {
    if (unsupportedCurrencies.length > 0) {
      warnings.push("This page shows a currency other than USD. No conversion was applied.");
    } else if (sawInstallment) {
      warnings.push("A monthly or installment price was ignored. Enter the full price.");
    } else {
      warnings.push("No price was found. Type the amount.");
    }
    return empty(
      document,
      origin,
      candidates,
      warnings,
      unsupportedCurrencies,
      dom.skippedSensitiveFields,
    );
  }
  const chosen = choosePrice(eligible, warnings);
  if (chosen.ambiguous) {
    return empty(
      document,
      origin,
      candidates,
      warnings,
      unsupportedCurrencies,
      dom.skippedSensitiveFields,
    );
  }
  const best = chosen.best;
  if (!best) {
    return empty(
      document,
      origin,
      candidates,
      warnings,
      unsupportedCurrencies,
      dom.skippedSensitiveFields,
    );
  }
  const agreed = candidates.some(
    (candidate) =>
      candidate.source === "json_ld" &&
      candidate.amountCents === best.amountCents &&
      candidate.currency === "USD" &&
      !candidate.installment &&
      !candidate.crossedOut &&
      candidate.score >= 50,
  );
  const pageText = (document.body?.textContent ?? "").toLowerCase();
  const taxLater =
    /tax calculated|shipping calculated|calculated at checkout|before tax|plus tax|shipping and tax/.test(
      pageText,
    );
  let amountKind = best.amountKind;
  let taxAndShippingIncluded: PurchaseDraft["taxAndShippingIncluded"] = taxForKind(amountKind);
  if (taxLater && (amountKind === "final_total" || amountKind === "estimated_total")) {
    amountKind = "subtotal";
    taxAndShippingIncluded = false;
  }
  if (amountKind === "subtotal") taxAndShippingIncluded = false;
  const title = productTitle(document, [
    ...json.offers.map((offer) => offer.title),
    ...structured.titles,
  ]);
  const confidence = confidenceFor(best, agreed);
  const draft = buildDraft({
    merchant: merchantFromOrigin(origin),
    siteOrigin: origin,
    ...(title ? { title } : {}),
    amountCents: best.amountCents,
    currency: "USD" as const,
    amountKind,
    taxAndShippingIncluded,
    extractionMethod: agreed ? "json_ld" : best.source,
    confidence,
    intendedPurchaseOn: scenarioToday(now),
  });
  if (!draft) {
    warnings.push("The detected amount could not be used. Type it instead.");
    return empty(
      document,
      origin,
      candidates,
      warnings,
      unsupportedCurrencies,
      dom.skippedSensitiveFields,
    );
  }
  return {
    draft,
    candidates,
    warnings: unique(warnings),
    unsupportedCurrencies,
    skippedSensitiveFields: dom.skippedSensitiveFields,
    ...pageHints(document, origin),
  };
}

/**
 * Reads a price from the element the person clicked.
 *
 * @param element - Click target. Form controls return no amount.
 * @param pageUrl - Tab URL. Only the origin is kept.
 * @param now - Clock for the scenario date. UTC calendar day.
 * @returns A `user_selected` draft, or null when the click is not one USD price.
 * Side effects: none. Does not read input values.
 */
export function extractFromElement(
  element: Element,
  pageUrl: string,
  now: Date = new Date(),
): ExtractionOutcome {
  const origin = originOfPage(pageUrl);
  if (isFormControl(element)) {
    return {
      draft: null,
      candidates: [],
      warnings: ["Form fields are not read."],
      unsupportedCurrencies: [],
      skippedSensitiveFields: 1,
      ...pageHints(element.ownerDocument, origin),
    };
  }
  const block = nearestCustomerPrice(element);
  const blockedCents = block ? centsFromPriceBlock(block) : null;
  if (block && blockedCents !== null && origin) {
    const title = sanitizeProductText(
      element.closest("article, main, body")?.querySelector("h1")?.textContent ?? "",
      160,
    );
    const draft = buildDraft({
      merchant: merchantFromOrigin(origin),
      siteOrigin: origin,
      ...(title ? { title } : {}),
      amountCents: blockedCents,
      currency: "USD" as const,
      amountKind: "item_price",
      taxAndShippingIncluded: "unknown",
      extractionMethod: "user_selected",
      confidence: "needs_confirmation",
      intendedPurchaseOn: scenarioToday(now),
    });
    return {
      draft,
      candidates: [],
      warnings: draft ? [] : ["The selected amount could not be used."],
      unsupportedCurrencies: [],
      skippedSensitiveFields: 0,
      ...pageHints(element.ownerDocument, origin),
    };
  }
  const text = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!origin) {
    return empty(
      element.ownerDocument,
      origin,
      [],
      ["This page URL cannot be used. Enter the merchant and amount."],
      [],
      0,
    );
  }
  if (text.length === 0 || text.length > 180) {
    return empty(element.ownerDocument, origin, [], ["Click the price itself."], [], 0);
  }
  const tokens = findMoneyTokens(text);
  const usd = tokens.filter((token) => token.currency === "USD");
  const other = unique(
    tokens.filter((token) => token.currency !== "USD").map((token) => token.currency),
  );
  if (other.length > 0 && usd.length === 0) {
    return empty(
      element.ownerDocument,
      origin,
      [],
      ["This page shows a currency other than USD. No conversion was applied."],
      other,
      0,
    );
  }
  if (usd.length !== 1) {
    return empty(element.ownerDocument, origin, [], ["Click the price itself."], other, 0);
  }
  const token = usd[0];
  if (!token)
    return empty(element.ownerDocument, origin, [], ["Click the price itself."], other, 0);
  if (clickedTokenIsInstallment(text, token)) {
    return empty(
      element.ownerDocument,
      origin,
      [],
      ["That looks like a monthly payment, not the full price."],
      other,
      0,
    );
  }
  const title = sanitizeProductText(
    element.closest("article, main, body")?.querySelector("h1")?.textContent ?? "",
    160,
  );
  const draft = buildDraft({
    merchant: merchantFromOrigin(origin),
    siteOrigin: origin,
    ...(title ? { title } : {}),
    amountCents: token.amountCents,
    currency: "USD" as const,
    amountKind: "item_price",
    taxAndShippingIncluded: "unknown",
    extractionMethod: "user_selected",
    confidence: "needs_confirmation",
    intendedPurchaseOn: scenarioToday(now),
  });
  return {
    draft,
    candidates: [],
    warnings: draft ? [] : ["The selected amount could not be used."],
    unsupportedCurrencies: other,
    skippedSensitiveFields: 0,
    ...pageHints(element.ownerDocument, origin),
  };
}

/**
 * Builds a draft from an amount the person typed.
 *
 * @param input.merchant - Visible merchant name. Markup is rejected.
 * @param input.siteOrigin - Sanitized origin.
 * @param input.amountCents - Positive integer cents, at most $250,000.00.
 * @param input.intendedPurchaseOn - Scenario date `YYYY-MM-DD`.
 * @param input.title - Optional product title.
 * @returns The draft, or a message when the contract rejects the fields.
 * Side effects: none.
 */
export function manualDraft(input: {
  merchant: string;
  siteOrigin: string;
  amountCents: number;
  intendedPurchaseOn: string;
  title?: string;
}): { ok: true; draft: PurchaseDraft } | { ok: false; message: string } {
  const draft = buildDraft({
    merchant: input.merchant,
    siteOrigin: input.siteOrigin,
    ...(input.title ? { title: input.title } : {}),
    amountCents: input.amountCents,
    currency: "USD" as const,
    amountKind: "user_entered",
    taxAndShippingIncluded: "unknown",
    extractionMethod: "manual",
    confidence: "high",
    intendedPurchaseOn: input.intendedPurchaseOn,
  });
  if (!draft) return { ok: false, message: "Enter a USD amount and a merchant." };
  return { ok: true, draft };
}

function buildDraft(value: unknown): PurchaseDraft | null {
  const parsed = purchaseDraftSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function confidenceFor(best: PriceCandidate, agreed: boolean): PurchaseDraft["confidence"] {
  if (best.score < 30) return "needs_confirmation";
  if (agreed || best.score >= 80) return "high";
  if (best.score >= 40) return "medium";
  return "needs_confirmation";
}

function taxForKind(kind: PurchaseDraft["amountKind"]): PurchaseDraft["taxAndShippingIncluded"] {
  if (kind === "final_total") return true;
  if (kind === "subtotal") return false;
  return "unknown";
}

function productTitle(document: Document, jsonTitles: readonly (string | null)[]): string | null {
  for (const title of jsonTitles) {
    if (title) return title;
  }
  const heading = document.querySelector("h1")?.textContent ?? "";
  return sanitizeProductText(heading, 160);
}

function demoteListPrice(candidates: PriceCandidate[]): PriceCandidate[] {
  const crossed = new Set(
    candidates
      .filter((candidate) => candidate.crossedOut)
      .map((candidate) => candidate.amountCents),
  );
  return candidates.map((candidate) => {
    if (candidate.source !== "json_ld" || !crossed.has(candidate.amountCents)) return candidate;
    return { ...candidate, crossedOut: true, score: 5 };
  });
}

function empty(
  document: Document,
  origin: string | null,
  candidates: PriceCandidate[],
  warnings: string[],
  unsupportedCurrencies: string[],
  skippedSensitiveFields: number,
): ExtractionOutcome {
  return {
    draft: null,
    candidates,
    warnings: unique(warnings),
    unsupportedCurrencies,
    skippedSensitiveFields,
    ...pageHints(document, origin),
  };
}

function pageHints(
  document: Document,
  origin: string | null,
): Pick<ExtractionOutcome, "merchantHint" | "titleHint"> {
  let merchantHint: string | null = null;
  if (origin) {
    try {
      merchantHint = merchantFromOrigin(origin);
    } catch {
      merchantHint = null;
    }
  }
  return { merchantHint, titleHint: titleFromDocument(document, merchantHint) };
}

/**
 * Picks one USD price.
 * A single structured amount wins over other visible prices. Ambiguity is
 * reported only when structured data is absent and those visible prices disagree,
 * or when the structured amounts themselves disagree.
 *
 * @param eligible - USD candidates that are not installments, crossed out, or below the score floor.
 * @param warnings - Mutated with one sentence when the page cannot be grounded.
 * @returns The chosen candidate. `ambiguous` means the caller should not build a draft.
 * Side effects: appends to `warnings`.
 */
function choosePrice(
  eligible: readonly PriceCandidate[],
  warnings: string[],
): { best: PriceCandidate | null; ambiguous: boolean } {
  const structured = eligible.filter((candidate) => candidate.structured);
  const structuredAmounts = unique(
    structured.map((candidate) => String(candidate.amountCents)),
  ).map((amount) => Number(amount));
  if (structuredAmounts.length > 1) {
    warnings.push("Structured prices on this page disagree. Select or type the amount.");
    return { best: null, ambiguous: true };
  }
  if (structuredAmounts.length === 1) {
    const structuredAmount = structuredAmounts[0];
    const labeledTotal = [...eligible]
      .filter((candidate) => !candidate.structured && candidate.score >= 80)
      .sort((left, right) => right.score - left.score)[0];
    if (
      labeledTotal &&
      structuredAmount !== undefined &&
      labeledTotal.amountCents !== structuredAmount
    ) {
      return { best: labeledTotal, ambiguous: false };
    }
    const best = [...structured].sort(
      (left, right) => right.score - left.score || left.amountCents - right.amountCents,
    )[0];
    return { best: best ?? null, ambiguous: false };
  }
  const ranked = [...eligible].sort(
    (left, right) => right.score - left.score || left.amountCents - right.amountCents,
  );
  const best = ranked[0];
  const second = ranked[1];
  if (!best) return { best: null, ambiguous: false };
  const clearTotal =
    best.score >= 80 &&
    (!second || best.score - second.score >= 20 || second.amountCents === best.amountCents);
  const ambiguous =
    !clearTotal &&
    second !== undefined &&
    second.amountCents !== best.amountCents &&
    best.score - second.score < 20;
  if (ambiguous) {
    warnings.push("More than one price is visible. Select or type the amount.");
    return { best: null, ambiguous: true };
  }
  return { best, ambiguous: false };
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
