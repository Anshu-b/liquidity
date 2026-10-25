# `components/how-built`

The `/how-built` essay. There is no Figma frame for it. It uses the same canvas, ink, surface, and
mono labels as the demo, with DM Sans rather than Fraunces.

## What each file is

| File                      | What it shows                                                                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ArchitectureDiagram.tsx` | Six boxes: pages, fixture model, engine, route handlers, Convex, providers. Each box says whether that piece runs.                                                    |
| `Boundaries.tsx`          | Who may compute, explain, propose, approve, and execute. Plus the source legend: fictional scenario, real sandbox, public observation, hypothetical.                  |
| `FormulaCard.tsx`         | The Alex oracle identities. Props are cents from `app/how-built/page.tsx`.                                                                                            |
| `TraceExample.tsx`        | The golden-path audit in order. Ids come from `components/demo/view-model/ids.ts` so they match Activity.                                                             |
| `SponsorMatrix.tsx`       | One card per adapter. Claude, CREAO, Nessie, Convex, and market prices say when they can run. CRS, Auth0, and FHFA stay "Not configured". Proof URL is "Unavailable". |

The page itself, in `app/how-built/page.tsx`, adds the lifecycle steps and the disclosure. The Figma
file is linked. Devpost is marked unavailable. No URL is invented.

## Props

`FormulaCard` takes `FormulaFigures`. `ArchitectureDiagram` takes the illustrative tax rates from
`app/illustrativeTaxCopy.ts`, which reads `assumptions.ts` at render. Do not set "Connected" on this
page. CRS, Auth0, and FHFA stay not configured. Do not describe a simulated sponsor success.

`TraceExample` imports the demo id helpers. If the fixture id scheme changes, this trace changes
with it. That coupling is deliberate.

## Adding or removing a section

Add a component under this folder and render it from `app/how-built/page.tsx`. Keep the disclosure
last. Removing the sponsor grid means the page no longer makes an evidence claim; do not replace it
with a logo wall.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`. Do not pass a secret or a raw provider body
into a prop.
