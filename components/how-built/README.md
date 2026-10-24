# `components/how-built`

Empty on purpose. Agent C builds the technical essay on `/how-built`.

## Owns

| Component                 | Responsibility                                                                                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ArchitectureDiagram.tsx` | The runtime diagram. Label what is real, what is fictional, and what is hypothetical.                                                   |
| `SponsorMatrix.tsx`       | One card per service: why it mattered, the operation, the reference, the status, what is simulated. Omit a sponsor that was not called. |
| `TraceExample.tsx`        | One audit trace with matching request ids. No secrets.                                                                                  |

## Public interface

Props are plain data the page already has. A sponsor card's status uses the same words as
`ProviderConnectionStatus`. Do not pass a secret or a raw provider body into a prop.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`. Do not hard-code "connected" for Claude,
CREAO, Nessie, or Convex in this scaffold. The placeholder page says "Not configured" because that
is the truth.
