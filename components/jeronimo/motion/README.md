# Jeronimo motion

Presentation only. These modules format published cents and dates. They do not rank strategies,
recompute a floor, or approve a movement.

Agent U mounts them. There is no preview route.

## Motion language

- **Checkout** is a solid forest curve in the upper band, labeled “At checkout”.
- **Later** is a copper curve in the lower gutter, then a dash, labeled “Later · {date}”. A later
  path never uses the checkout label, including when its destination is the purchase.
- **Locked** nodes draw a lock, say “Excluded”, and drop every path that touches them.
- **Needs approval** is a real plan with `data-emphasis="needs-approval"`. The copy says approval is
  required.
- **Infeasible**, including an empty `timeline.withPlan`, uses “No feasible funding strategy under
  these constraints.” `data-emphasis` stays `none`. A holding path marked `checkout` is not drawn.
- Durations stay under a second. The candidate reveal staggers at 150ms and finishes under 1.5s.
  Reduced motion snaps to the final state (`motionSeconds` returns 0).
- Animated properties are opacity, transform, and SVG `pathLength`. The forecast morph updates one
  path.

## Props

`CapitalFlowDiagram` (also exported as `CapitalFlow`)

- `analysis: FundingAnalysis` — published result
- `candidateId?: string | null` — omit for `recommendedCandidateId`; null draws nodes only
- `selection?: FlowSelection | null` — controlled selection
- `onSelect?: (selection: FlowSelection | null) => void`
- `departingFlows?: FundingFlow[]` — previous paths that fade out
- `animate?: boolean` — false skips the draw; reduced motion does too

`FlowSelection` is `{ type: "node"; id: string }` or `{ type: "flow"; id: string }`. A flow id is
`flowKey(flow)`.

`AnalysisSequence` takes `analysis` and optional `animate`. Rejected rows stay struck through with
`rejectionReasons`. The recommended row is last. `data-emphasis` is `needs-approval` or
`recommended` only for that row, and only that row sets `layoutId` to `RECOMMENDATION_LAYOUT_ID`.
Wrap this list and the recommendation card in `JeronimoLayoutGroup`. An empty `withPlan` does not
receive that id.

`AnimatedNumber` takes `amountCents: number | null`. Null renders “Not computed”.

`JeronimoLayoutGroup` wraps the analysis sequence and the recommendation card. The winner uses
`layoutId={RECOMMENDATION_LAYOUT_ID}` (`"jeronimo-recommendation"`).

`FundingAnalysis` is imported from `@/lib/contracts/fundingAnalysis`. Do not declare a second copy,
and do not compute a second set of cents in the view.
