# Extension test matrix

Purchase-impact rows from the experience addendum. These are automated checks against the in-memory
gateway. They are not a live Chrome session and not a merchant-site pass. Live product URLs stay out
of this file until a later pass records them.

`GET /api/activity` is already merged in PR #17. This change does not edit it. An extension bearer
stays `403` on that route, which the pairing test covers.

| ID  | Check                                                                | Where                                                                                 | Result                                                                                                       |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| T18 | Card purchase leaves the issued statement amount unchanged           | `tests/unit/scenarioImpact.test.ts` and `tests/unit/extension/purchaseImpact.test.ts` | Issued statement stays `300000` cents. Payable date is `2026-12-05`, timing `estimated`.                     |
| T19 | Insufficient available credit rejects the card without inventing one | `tests/unit/scenarioImpact.test.ts`                                                   | A card with `availableCreditCents` of `1000` and a `25000` purchase is not applied.                          |
| T19 | Demo card has no available-credit field                              | `tests/unit/extension/purchaseImpact.test.ts`                                         | The route warns `card_available_credit_unknown` and omits a credit delta. It does not invent a limit.        |
| T20 | Debit moves checking on the purchase date; the card does not         | Both files above                                                                      | Debit `debitCashDeltaCents` is the negative amount. Card checking on that date matches the unapplied lane.   |
| T24 | Providers are not connected                                          | `tests/unit/extension/purchaseImpact.test.ts`                                         | Statuses stay `not_configured`. The preview still returns the stored forecast. The snapshot is unchanged.    |
| T25 | Amount changes from `$300` to `$2,000`                               | `tests/unit/extension/purchaseImpact.test.ts`                                         | Debit deltas are `-30000` and `-200000`. The scenario hashes differ.                                         |
| T26 | Payroll delay, then Jordan                                           | `tests/unit/extension/purchaseImpact.test.ts`                                         | The delayed session's `workspaceVersion` moves. Jordan's hash is not Alex's. Jordan's snapshot is unchanged. |
| T28 | Two analyses                                                         | `tests/unit/extension/pairing.test.ts`                                                | Both return the same `scenarioHash`. The workspace document is unchanged.                                    |

The popup copies verdict, safe-to-spend before/after, timeline points, and reasons from that body.
`tests/unit/extension/impactView.test.ts` checks the copy. It does not compute a second balance.
