/**
 * @module
 * Demo route `/demo`. Shows the seed oracles so the numbers are visible, and
 * labels them as fixtures. The projector and the optimizer are not called.
 */
import type { Metadata } from "next";
import { alexOracle, jordanOracle } from "@/lib/demo";
import { Badge, Card, MoneyAmount, StatusPill } from "@/components/ui";

export const metadata: Metadata = {
  title: "Demo",
};

/**
 * Demo placeholder.
 *
 * @returns The Alex funding identities and Jordan's structural facts from the committed oracles.
 * Side effects: none. Importing the fixtures parses them; it does not contact a provider.
 */
export default function DemoPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Demo</h1>
        <Badge tone="neutral">Placeholder</Badge>
        <StatusPill label="Scenario-only" tone="attention" detail="No provider connected" />
      </div>
      <p className="max-w-2xl text-muted">
        Agent C builds Autopilot, Capital Studio, Activity, and Ask on this route. The figures below
        are the committed seed oracle, not a plan the finance engine calculated.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <Card eyebrow="Alex · paycheck on time" title="Savings funding">
          <MoneyAmount
            amountCents={alexOracle.onTimePayroll.netSavingsContributionCents}
            label="On-time net savings contribution"
          />
          <p className="mt-2 text-sm text-muted">
            Net savings used if the October 30 paycheck arrives.
          </p>
        </Card>
        <Card eyebrow="Alex · paycheck delayed" title="Savings funding">
          <MoneyAmount
            amountCents={alexOracle.delayedPayroll.netSavingsContributionCents}
            label="Delayed net savings contribution"
          />
          <p className="mt-2 text-sm text-muted">
            Net savings used if payroll misses the November 5 statement.
          </p>
        </Card>
        <Card eyebrow="Alex · before Oct 29" title="Early top-up">
          <MoneyAmount
            amountCents={alexOracle.onTimePayroll.earlyTopUp.amountCents}
            label="Early savings top-up"
          />
          <p className="mt-2 text-sm text-muted">
            Minimum transfer so rent can be funded on the buffered date without breaking the
            checking floor.
          </p>
        </Card>
      </div>
      <Card eyebrow="Jordan · Capital Studio" title="What the seed commits">
        <p className="text-sm text-muted">
          Need <MoneyAmount amountCents={jordanOracle.needCents} label="Jordan funding need" /> in{" "}
          {jordanOracle.horizonDays} days. Existing securities-backed line at 9.5% APR, variable.
          The hypothetical home-equity line is not a funding source:{" "}
          {jordanOracle.hypotheticalHeloc.requiredLabel}. No optimal cost is published in this
          scaffold.
        </p>
      </Card>
    </div>
  );
}
