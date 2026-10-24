# `lib/agents`

Claude and the CREAO packet builder. The CREAO HTTP client lives in `lib/providers/creao`.
`docs/providers.md` is the map Agent E should read.

## Owns

| Export                                             | Role                                                 |
| -------------------------------------------------- | ---------------------------------------------------- |
| `createClaudeAdapter`                              | `lib/agents/explainer`. One Messages call. No tools. |
| `createCreaoAdapter`                               | Re-export of `lib/providers/creao`.                  |
| `buildIncidentPacket`                              | Minimized packet. The caller supplies the summaries. |
| `CLAUDE_READ_ONLY_TOOLS` and the timeout constants | Re-exported from `@/lib/contracts`.                  |

`explain` treats `evidenceRefs` as the fact list from `explanationFacts`. Dollar figures that are
not in that list are rejected and a deterministic template is returned with `provenance: "fixture"`.

`healthCheck` reports `not_configured` when the key is missing or the mode is fixture. Claude
becomes `connected` only after a citation-clean explanation in this process. CREAO becomes
`connected` only after `GET /runs` on the app succeeds.

## Must not import

`lib/finance`, `lib/demo`, React, Convex, UI components. The explainer receives facts. It does not
call the optimizer and it does not approve work items.
