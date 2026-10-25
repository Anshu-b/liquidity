# Forecast timeline

`ForecastTimeline` takes `analysis: FundingAnalysis` and optional `animate`.

Checking closings are three lines: baseline (muted), with purchase (copper), and with plan (forest).
The dashed line is `checkingFloorCents`. A day whose purchase closing is under that floor gets a
copper dot. Paycheck, statement, and bill markers keep their published dates.

The readout under the chart is the scrubbed day's published checking and savings. Arrow keys move
across published dates. A missing lane says "not published". An empty `withPlan` sets
`data-plan="absent"` and does not draw a plan line.

At most 60 dates are plotted. Dropped dates are omitted. They are not averaged into a new balance.
