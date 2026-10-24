/**
 * @module
 * Deterministic explanation used when Claude is not called or its text cites
 * a dollar amount that is not in the facts.
 */

/**
 * Quotes the fact list and adds no dollar amount of its own.
 *
 * @param facts - Sentences the engine already produced. The first eight are quoted.
 * @returns A short explanation. An empty fact list states no amount.
 * Side effects: none.
 */
export function templateExplanation(facts: readonly string[]): string {
  if (facts.length === 0) {
    return "No deterministic facts were supplied, so this explanation states no dollar amount.";
  }
  return `Deterministic explanation. ${facts.slice(0, 8).join(" ")}`;
}
