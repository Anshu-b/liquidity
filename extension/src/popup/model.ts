/**
 * Popup state that does not touch Chrome.
 * Reopening the popup restores the review and does not start an analysis.
 */
import type { PurchaseDraft, PurchaseImpactResult } from "../../../lib/contracts/extension";

/** Where the Analyze button is. `loading` is the only in-flight state. */
export type AnalyzeState = "idle" | "loading" | "result" | "error";

/** Review state kept in memory. A stored draft is not an analysis. */
export interface PopupReview {
  paired: boolean;
  personaId: "alex" | "jordan" | null;
  draft: PurchaseDraft | null;
  analyzeState: AnalyzeState;
  result: PurchaseImpactResult | null;
  errorMessage: string | null;
  /** True only after the person clicks Analyze. Reopen sets this back to false. */
  pendingAnalyze: boolean;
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
  personaId: "alex" | "jordan" | null;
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
