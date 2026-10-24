/**
 * @module
 * Rejects dollar figures in an explanation that are not present in the facts.
 * Equivalent formatting of the same cent amount is allowed (`$1,519` and `$1,519.00`).
 */

const TOKEN = /(?<![\w.])-?\$\d[\d,]*(?:\.\d+)?/g;
const PARSED = /(?<![\w.])(-?)\$(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{2}))?(?!\d)/g;
const FRACTION = /\.(\d+)$/;

/**
 * Collects dollar tokens and returns those the facts do not support.
 *
 * @param answer - Text that will be shown to a person.
 * @param facts - Sentences from `explanationFacts`, or the same strings passed as evidence.
 * @returns Dollar tokens that are not an exact substring of the facts and not the same cent amount.
 * A fraction other than exactly two digits is never treated as the same cent amount.
 * Side effects: none.
 */
export function uncitedDollarTokens(answer: string, facts: readonly string[]): string[] {
  const factText = facts.join("\n");
  const allowed = new Set(centValues(factText));
  const offenders: string[] = [];
  for (const match of answer.matchAll(TOKEN)) {
    const token = match[0];
    if (factText.includes(token)) continue;
    // `$1,519.001` contains the cited prefix `$1,519`. Extra fraction digits are a different figure.
    const fraction = FRACTION.exec(token);
    if (fraction !== null && fraction[1].length !== 2) {
      offenders.push(token);
      continue;
    }
    const cents = centValues(token);
    if (cents.length === 1 && allowed.has(cents[0])) continue;
    offenders.push(token);
  }
  return offenders;
}

/**
 * @param text - A fact, an answer, or one dollar token.
 * @returns Cent amounts for well-formed dollar figures. A token with 1 or 3+ decimals contributes nothing.
 * Side effects: none.
 */
export function centValues(text: string): number[] {
  const values: number[] = [];
  for (const match of text.matchAll(PARSED)) {
    const whole = match[2]?.replace(/,/g, "") ?? "0";
    const fraction = match[3] ?? "00";
    const cents = Number(whole) * 100 + Number(fraction);
    if (!Number.isSafeInteger(cents)) continue;
    values.push(match[1] === "-" ? -cents : cents);
  }
  return values;
}
