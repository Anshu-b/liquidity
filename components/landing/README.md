# `components/landing`

Empty on purpose. Agent C adds the landing sections. The scaffold page in `app/page.tsx` is a
placeholder that already uses the headline and the tokens.

## Owns

These files, when they are created:

| Component           | Responsibility                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Hero.tsx`          | Headline, subhead, primary `ButtonLink` to `/demo`, secondary link to how it works.                                   |
| `WorkflowStory.tsx` | Three steps: see capital, plan ahead, move with permission.                                                           |
| `TrustSection.tsx`  | No real transactions in the public demo. Approvals and an audit trail. Not a lender, not tax advice, not a brokerage. |
| `Footer.tsx`        | Link to `/how-built` and the disclaimer. The layout footer is the scaffold version.                                   |

## Public interface

Each component is a server component unless it needs state. Props should be plain data, not a Convex
client. The hero illustration is labeled as an illustration. It is not Alex's ledger.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`. Do not import sponsor logos as
customer endorsements. Do not use Inter.
