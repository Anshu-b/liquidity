/**
 * @module
 * Orders published candidates for the analysis sequence.
 * The recommended id is drawn last. This does not rank by cost.
 */
import type { FundingAnalysisCandidate } from "@/lib/contracts/fundingAnalysis";

/**
 * Puts the recommended candidate last and keeps every other row in published order.
 *
 * @param candidates - Candidates in the order the analysis published them.
 * @param recommendedCandidateId - The published recommendation, or null when nothing is recommended.
 * @returns A new array. A null or unknown recommendation returns the published order unchanged.
 * Side effects: none.
 */
export function sequenceOrder(
  candidates: readonly FundingAnalysisCandidate[],
  recommendedCandidateId: string | null,
): FundingAnalysisCandidate[] {
  if (!recommendedCandidateId) return [...candidates];
  const winner = candidates.find((candidate) => candidate.id === recommendedCandidateId);
  if (!winner) return [...candidates];
  return [...candidates.filter((candidate) => candidate.id !== recommendedCandidateId), winner];
}
