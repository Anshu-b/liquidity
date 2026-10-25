/**
 * @module
 * Card limit and balance for the Jeronimo diagram.
 *
 * The published card node is available credit after the dinner, not the limit
 * and not the amount owed. These figures come from the fixture account.
 */
import { jeronimoPersona } from "@/lib/demo/jeronimo/fixture";

/** Limit, amount owed, and the issued statement, in cents, before the dinner. */
export interface JeronimoCardFacts {
  limitCents: number;
  owedCents: number;
  issuedStatementCents: number;
}

/**
 * Reads the fixture card when the diagram node is that account.
 *
 * @param accountId - Diagram node id. Any other id returns null.
 * @returns Limit, owed, and the issued statement, in cents. Null when this node
 *   is not the fixture card or the account has no limit and balance.
 * Side effects: none.
 */
export function jeronimoCardFacts(accountId: string): JeronimoCardFacts | null {
  const card = jeronimoPersona.accounts.find(
    (account) => account.id === accountId && account.kind === "credit_card",
  );
  if (!card) return null;
  if (card.creditLimitCents === undefined || card.currentBalanceCents === undefined) return null;
  return {
    limitCents: card.creditLimitCents,
    owedCents: card.currentBalanceCents,
    issuedStatementCents: card.statementBalanceCents ?? 0,
  };
}
