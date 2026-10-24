/**
 * @module
 * Typed failures for the pure finance engine.
 *
 * Callers can branch on `code` without parsing English. Messages are safe to
 * show in a demo: they name accounts and constraints, never secrets.
 */

/**
 * A deterministic engine failure.
 * `code` is a stable token (`insufficient_lot`, `unbalanced_transfer`, …).
 */
export class FinanceError extends Error {
  readonly code: string;

  /**
   * @param code - Stable machine token.
   * @param message - Sentence a person can read. No secrets, no raw documents.
   */
  constructor(code: string, message: string) {
    super(message);
    this.name = "FinanceError";
    this.code = code;
  }
}
