/**
 * @module
 * Presentation guards. They decide emphasis from published flags.
 * They do not re-check a floor, a tax, or a settlement date.
 */
import type { FundingAnalysis, FundingAnalysisCandidate } from "@/lib/contracts/fundingAnalysis";

/**
 * How a diagram may draw a candidate.
 * `recommended` is the only success tone. `needs_approval` is a real plan that
 * still needs a person. An empty `withPlan` is `infeasible`.
 */
export type DiagramTone = "recommended" | "needs_approval" | "feasible" | "infeasible" | "empty";

/**
 * Whether the optimized forecast was published.
 *
 * @param analysis - The published result.
 * @returns False when `timeline.withPlan` is empty. An empty lane is not a success.
 * Side effects: none.
 */
export function withPlanPublished(analysis: FundingAnalysis): boolean {
  return analysis.timeline.withPlan.length > 0;
}

/**
 * Whether a candidate may receive the success emphasis.
 *
 * @param analysis - The published result, including its status and timeline.
 * @param candidate - The candidate on screen, or null when nothing is drawn.
 * @returns True only when status is `feasible`, the candidate is feasible, it is the recommended id, and `withPlan` is non-empty.
 * `needs_approval` and `infeasible` never return true.
 * Side effects: none.
 */
export function allowsSuccessEmphasis(
  analysis: FundingAnalysis,
  candidate: FundingAnalysisCandidate | null,
): boolean {
  if (!candidate) return false;
  if (analysis.status !== "feasible") return false;
  if (!candidate.feasible) return false;
  if (analysis.recommendedCandidateId !== candidate.id) return false;
  if (!withPlanPublished(analysis)) return false;
  return true;
}

/**
 * Picks the diagram tone for a candidate.
 *
 * @param analysis - The published result.
 * @param candidate - The candidate being drawn, or null.
 * @returns `infeasible` when status is infeasible, the candidate failed, or `withPlan` is empty.
 * `needs_approval` when that status names this feasible candidate and the plan lane exists.
 * Side effects: none.
 */
export function diagramTone(
  analysis: FundingAnalysis,
  candidate: FundingAnalysisCandidate | null,
): DiagramTone {
  if (analysis.status === "infeasible" || !withPlanPublished(analysis)) return "infeasible";
  if (!candidate) return "empty";
  if (!candidate.feasible) return "infeasible";
  if (analysis.recommendedCandidateId === candidate.id && analysis.status === "needs_approval") {
    return "needs_approval";
  }
  if (allowsSuccessEmphasis(analysis, candidate)) return "recommended";
  return candidate.flows.length === 0 ? "empty" : "feasible";
}

/**
 * Sentence above the diagram.
 *
 * @param tone - The tone from `diagramTone`.
 * @returns Plain language. Infeasible copy does not call the plan funded, approved, or safe.
 * Side effects: none.
 */
export function diagramMessage(tone: DiagramTone): string {
  if (tone === "infeasible") return "No feasible funding strategy under these constraints.";
  if (tone === "empty") return "No movement was published for this result.";
  if (tone === "needs_approval") {
    return "This plan needs approval before anything moves. Forest lines settle at checkout. Copper lines settle later, on the date shown.";
  }
  return "Forest lines settle at checkout. Copper lines settle later, on the date shown.";
}

/**
 * Finds a candidate without ranking the list.
 *
 * @param analysis - The published result.
 * @param candidateId - A specific id, null for none, or omitted to use `recommendedCandidateId`.
 * @returns The matching candidate, or null when the id is absent.
 * Side effects: none.
 */
export function resolveCandidate(
  analysis: FundingAnalysis,
  candidateId?: string | null,
): FundingAnalysisCandidate | null {
  if (candidateId === null) return null;
  const id = candidateId ?? analysis.recommendedCandidateId;
  if (!id) return null;
  return analysis.candidates.find((candidate) => candidate.id === id) ?? null;
}
