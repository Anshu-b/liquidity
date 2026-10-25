# `components/demo`

Shared pieces still imported by Capital Studio and Jeronimo.

The Alex autopilot shell is gone. `DemoApp`, the presenter rail, and the Autopilot / Activity / Ask
sections are not on `/demo`. `/demo` is Jeronimo. Capital Studio is `?persona=ishayu` or
`?studio=ishayu`. `?persona=jordan` and `?studio=jordan` are aliases.

What remains:

| Path                                                                 | Who imports it                                                                                                    |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `scenario-lab/`, `timeline/`, `chrome.ts`                            | Capital Studio's details dialog, when a scenario is passed. `chrome.ts` is also used by Jeronimo's explain stage. |
| `PortfolioGuardrails.tsx`, `PolicyConfirmation.tsx`, `policyCopy.ts` | Capital Studio, when guardrails and a dispatcher are passed.                                                      |
| `state/types.ts`, `view-model/types.ts`                              | Those same Capital Studio props.                                                                                  |
| `decision/planCopy.ts`                                               | Jeronimo headlines.                                                                                               |
| `activity/replay.ts`                                                 | Jeronimo's developer drawer.                                                                                      |
| `view-model/ids.ts`                                                  | No importer after the `/how-built` redesign. The file stays.                                                      |
| `ExtensionConnect.tsx`                                               | Jeronimo's footer and Capital Studio's header. Mount it with `screen`.                                            |

The standalone Capital Studio route does not pass `scenario`, `guardrails`, or `dispatch`, so the
lab and the guardrail panel are not on that screen today. The imports stay so that route can keep
using them.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`. Do not mark a provider
connected. Do not set a work item to `POSTED` from the browser.
