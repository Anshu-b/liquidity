# `lib/agents`

Claude and CREAO. Agent D implements the HTTP calls. The factories throw. They do not return a
sample sentence or a sample run id.

## Owns

| Export                                             | Contract                                  |
| -------------------------------------------------- | ----------------------------------------- |
| `createClaudeAdapter`                              | `ClaudeAdapter.explain`. Read-only tools. |
| `createCreaoAdapter`                               | `startRecovery`, `getRecovery`.           |
| `buildIncidentPacket`                              | Minimized `CreaoIncidentPacket`.          |
| `CLAUDE_READ_ONLY_TOOLS` and the timeout constants | Re-exported from `@/lib/contracts`.       |

Tool names: `get_financial_snapshot`, `get_due_obligations`, `get_plan_candidates`,
`get_plan_audit`, `explain_cost_breakdown`. There is no execution tool. Maximum 8 calls. 12 second
foreground budget. CREAO poll cap 2 seconds, background budget 45 seconds.

## Public interface

The factories above. `healthCheck` reports `not_configured` when the environment is empty, and
`connected` only after a live call. `liveCallVerified` is the boolean that records that fact.

## Must not import

`lib/finance`, `lib/demo`, React, Convex, UI components. Adapters receive already-built packets.
They do not query the database and they do not approve work items.
