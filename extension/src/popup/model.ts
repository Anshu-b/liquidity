/**
 * Popup state that does not touch Chrome.
 * Reopening the popup restores the review and does not start an analysis.
 * Drafts are keyed by tab id and page URL so one store page cannot keep another's price.
 */
import type { PurchaseDraft, PurchaseImpactResult } from "../../../lib/contracts/extension";
import { dollarsToCents } from "../extract/money";
import { manualDraft } from "../extract/pipeline";
import { merchantFromOrigin } from "../extract/sanitize";

/** Where the Analyze button is. `loading` is the only in-flight state. */
export type AnalyzeState = "idle" | "loading" | "result" | "error";

/** Review state kept in memory. A stored draft is not an analysis. */
export interface PopupReview {
  paired: boolean;
  personaId: string | null;
  draft: PurchaseDraft | null;
  analyzeState: AnalyzeState;
  result: PurchaseImpactResult | null;
  errorMessage: string | null;
  /** True only after the person clicks Analyze. Reopen sets this back to false. */
  pendingAnalyze: boolean;
}

/** Retired demo names. Popup copy must not show either word. */
const RETIRED_PERSONA = /\balex\b|\bjordan\b/i;

const PAIRING_LABELS: Record<string, string> = {
  alex: "Jeronimo's sample workspace",
  jeronimo: "Jeronimo's sample workspace",
  jordan: "Ishayu",
  ishayu: "Ishayu",
  custom: "Your situation",
  judge: "Your situation",
};

/**
 * Name shown for the paired workspace.
 *
 * @param personaId - Server persona id. `alex` and `jordan` stay the seeded ids. Not a dollar amount.
 * @param displayName - Name from the pair response when the server sends one. A label that says Alex or Jordan is ignored.
 * @returns Jeronimo's sample workspace, Ishayu, Your situation, or another label that does not use the retired names. Does not throw.
 * Side effects: none.
 */
export function personaName(personaId: string, displayName?: string | null): string {
  const named = displayName?.trim();
  if (named && !RETIRED_PERSONA.test(named)) return named;
  const mapped = PAIRING_LABELS[personaId.trim().toLowerCase()];
  if (mapped) return mapped;
  const titled = personaId
    .trim()
    .replace(/[_-]+/g, " ")
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  if (!titled || RETIRED_PERSONA.test(titled)) return "Your situation";
  return titled;
}

/**
 * Starts a closed popup from what session storage still holds.
 *
 * @param saved.paired - Whether a capability is still stored.
 * @param saved.personaId - Display persona from that capability, or null.
 * @param saved.draft - The last reviewed draft, if the person had one.
 * @returns Idle review state. `pendingAnalyze` is false and `result` is null, so nothing is fetched.
 * Side effects: none.
 */
export function reopenPopup(saved: {
  paired: boolean;
  personaId: string | null;
  draft: PurchaseDraft | null;
}): PopupReview {
  return {
    paired: saved.paired,
    personaId: saved.personaId,
    draft: saved.draft,
    analyzeState: "idle",
    result: null,
    errorMessage: null,
    pendingAnalyze: false,
  };
}

/**
 * Records that the person clicked Analyze.
 *
 * @param review - Current review. A missing draft or an unpaired popup stays idle.
 * @returns Loading state with `pendingAnalyze` true, or the same review when analysis must not start.
 * Side effects: none.
 */
export function requestAnalyze(review: PopupReview): PopupReview {
  if (!review.paired || !review.draft) return review;
  return {
    ...review,
    analyzeState: "loading",
    result: null,
    errorMessage: null,
    pendingAnalyze: true,
  };
}

/**
 * True when Analyze may be clicked.
 *
 * @param review - Current review.
 * @returns True when a capability and a draft exist and a request is not already running.
 * Side effects: none.
 */
export function canAnalyze(review: PopupReview): boolean {
  return review.paired && review.draft !== null && review.analyzeState !== "loading";
}

/** One reviewed draft kept for a single tab URL. */
export interface StoredTabDraft {
  tabId: number;
  pageUrl: string;
  draft: PurchaseDraft;
}

/** A price picked on the page, ready for the next popup open. */
export interface StoredSelection {
  tabId: number;
  pageUrl: string;
  draft: PurchaseDraft | null;
  warnings: string[];
}

/**
 * Drops the fragment so a hash change is still the same product page.
 *
 * @param url - Tab URL. Invalid text is returned unchanged.
 * @returns The URL without a hash.
 * Side effects: none.
 */
export function pageKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return url;
  }
}

/**
 * True when two tab URLs are the same page.
 *
 * @param left - Stored URL.
 * @param right - The active tab URL.
 * @returns True when the URLs match after the fragment is removed.
 * Side effects: none.
 */
export function samePage(left: string, right: string): boolean {
  return pageKey(left) === pageKey(right);
}

/**
 * Finds the draft saved for this tab and this URL.
 *
 * @param records - Session drafts. At most one row per tab id is kept by {@link rememberDraft}.
 * @param tabId - Active tab. A different tab's row is ignored.
 * @param pageUrl - Active tab URL. A previous URL on this tab is ignored.
 * @returns The matching draft, or null when the page changed.
 * Side effects: none.
 */
export function draftForTab(
  records: readonly StoredTabDraft[],
  tabId: number,
  pageUrl: string,
): PurchaseDraft | null {
  const match = records.find((row) => row.tabId === tabId && samePage(row.pageUrl, pageUrl));
  return match?.draft ?? null;
}

/**
 * Replaces any row for the same tab and keeps the newest eight.
 *
 * @param records - Existing rows.
 * @param next - The draft for the active tab. `pageUrl` is the current URL.
 * @returns The updated list. An older URL for this tab id is dropped.
 * Side effects: none.
 */
export function rememberDraft(
  records: readonly StoredTabDraft[],
  next: StoredTabDraft,
): StoredTabDraft[] {
  return [next, ...records.filter((row) => row.tabId !== next.tabId)].slice(0, 8);
}

/**
 * Words for where the reviewed amount came from.
 *
 * @param draft - The draft Analyze would send, or null when the amount is incomplete.
 * @returns "Picked from page" for a click selection, "Typed in" for a manual amount,
 *   "Read from the page" for extraction, or null when there is no draft.
 * Side effects: none.
 */
export function priceProvenance(draft: PurchaseDraft | null): string | null {
  if (!draft) return null;
  if (draft.extractionMethod === "user_selected") return "Picked from page";
  if (draft.extractionMethod === "manual") return "Typed in";
  return "Read from the page";
}

/**
 * Copies a clicked price onto the tab draft list before the pending selection is cleared.
 * The next popup open reads that list, so the pick survives after the selection key is removed.
 *
 * @param records - Drafts already stored. Unrelated tabs are kept.
 * @param selection - Value written by the in-page overlay. A null draft does not change the list.
 * @param tabId - Active tab. A selection for another tab is ignored.
 * @param pageUrl - Active tab URL. A selection for another page is ignored.
 * @returns The list to store. The picked draft replaces any older row for this tab.
 * Side effects: none.
 */
export function keepPickedDraft(
  records: readonly StoredTabDraft[],
  selection: StoredSelection,
  tabId: number,
  pageUrl: string,
): StoredTabDraft[] {
  if (!selection.draft || !Number.isInteger(tabId)) return [...records];
  if (!selectionMatches(selection, tabId, pageUrl)) return [...records];
  return rememberDraft(records, {
    tabId,
    pageUrl: pageKey(pageUrl),
    draft: selection.draft,
  });
}

/**
 * True when a stored price pick belongs to the tab that is opening the popup.
 *
 * @param selection - Value written by the in-page overlay.
 * @param tabId - Active tab. `0` means the overlay did not learn the id and the URL must match.
 * @param pageUrl - Active tab URL.
 * @returns True when the pick should replace the review.
 * Side effects: none.
 */
export function selectionMatches(
  selection: StoredSelection,
  tabId: number,
  pageUrl: string,
): boolean {
  if (!samePage(selection.pageUrl, pageUrl)) return false;
  return selection.tabId === 0 || selection.tabId === tabId;
}

/**
 * Builds the draft the Analyze button uses.
 * The origin comes from the active tab even when extraction found no price.
 * A blank merchant falls back to that origin's hostname so an amount above zero is enough.
 *
 * @param input.merchant - Typed merchant. Blank uses the hostname.
 * @param input.title - Typed product title. Optional.
 * @param input.amountText - Dollars the person typed, such as `199.99`.
 * @param input.origin - Tab origin. Null keeps Analyze disabled.
 * @param input.extracted - Last successful extract. Returned unchanged when the fields still match.
 * @param input.intendedPurchaseOn - Scenario date `YYYY-MM-DD`.
 * @returns The reviewed draft, or null when the origin or a positive USD amount is missing.
 * Side effects: none.
 */
export function buildReviewDraft(input: {
  merchant: string;
  title: string;
  amountText: string;
  origin: string | null;
  extracted: PurchaseDraft | null;
  intendedPurchaseOn: PurchaseDraft["intendedPurchaseOn"];
}): PurchaseDraft | null {
  const amountCents = dollarsToCents(input.amountText);
  if (!input.origin || amountCents === null) return null;
  let merchant = input.merchant.trim();
  if (!merchant) {
    try {
      merchant = merchantFromOrigin(input.origin);
    } catch {
      return null;
    }
  }
  const extracted = input.extracted;
  if (
    extracted &&
    extracted.amountCents === amountCents &&
    extracted.merchant === merchant &&
    (extracted.title ?? "") === input.title.trim() &&
    extracted.siteOrigin === input.origin
  ) {
    return extracted;
  }
  const manual = manualDraft({
    merchant,
    siteOrigin: input.origin,
    amountCents,
    intendedPurchaseOn: input.intendedPurchaseOn,
    ...(input.title.trim() ? { title: input.title.trim() } : {}),
  });
  return manual.ok ? manual.draft : null;
}
