# Motion

Presentation for the landing page and the demo. None of it computes money, approves a plan, or
places an order. Durations stay under a second so `/demo?presenter=1` remains nine steps and fits in
two minutes.

`prefers-reduced-motion: reduce` snaps counts to the engine figure and skips shake, stagger,
shimmer, pulse, and the approval flash. The words stay.

## Pieces

| Component                      | What it does                                                                                                                                                                     | Where it is used                                                                                                                |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `CountUpMoney`                 | Counts integer cents toward the latest engine figure. The first paint is instant. A rise is copper, a fall is forest, then the figure settles to ink. Null stays "Not computed". | Savings funding total, the replan "after" figure, safe to spend on Autopilot and in Capital Studio                              |
| `MorphFrame`                   | Eases the before/after row when the delayed plan arrives                                                                                                                         | Payroll-delay banner                                                                                                            |
| `StaggerList` / `StaggerItem`  | Cards enter a few dozen milliseconds apart                                                                                                                                       | Account tiles, funding-strategy cards                                                                                           |
| `StaggerGroup` / `StaggerCard` | Same entrance for a grid that is not a list                                                                                                                                      | Funding-flow rows, modeled-sale candidates                                                                                      |
| `ThinkingTrail`                | Shimmer and step ticks. The steps are fixed sentences. They do not invent a balance or a run id                                                                                  | Recomputing the funding total, CREAO while the six recovery fields are still absent, Ask while the assistant route is in flight |
| `StaggerList` on recovery      | Reveals failure, comparison, proposal, evidence, next question, and the proposed candidate as they arrive                                                                        | Recovery chip in Autopilot. The proposed candidate is also labeled on the matching strategy card                                |
| `LivePulse`                    | A dot beside a provider pill                                                                                                                                                     | Only when provenance is `live` and `liveCallVerified` is true. Fixture pills do not pulse                                       |
| `ApproveBurst`                 | A short mint flash and the line "Approved · simulation only"                                                                                                                     | The recommendation card after approval. It plays once                                                                           |
| `Shake`                        | A copper ring and a short horizontal shake                                                                                                                                       | A modeled-sale bundle that does not fund, and a holding left out of the analysis                                                |
| `countTone`, `MOTION`          | Shared tone and durations                                                                                                                                                        | The components above. Unit-tested in `tests/unit/motion.test.ts`                                                                |

Landing polish is CSS, not a timer: `hero-wash`, `glass-card`, and `hero-rise` on `/`. The demo
stage uses a light mint wash (`demo-stage`).

`framer-motion` is pinned to 12.23.24 with `motion-dom` 12.23.23. A newer `motion-dom` drops an
export this version of `framer-motion` still imports, and the demo page fails to compile.

## What motion does not do

- It does not add a presenter step or a fourth page.
- It does not label a fixture mark as live.
- It does not say a trade was placed or that assets were sold.
- A blocked leg shakes. It is not submitted.
