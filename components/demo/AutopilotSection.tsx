/**
 * @module
 * Alex autopilot. Frame 02 on time, frame 04 after the paycheck delay.
 */
import { Button } from "@/components/ui";
import { AccountGrid } from "@/components/demo/AccountGrid";
import { AgentPanel } from "@/components/demo/AgentPanel";
import { CashForecast } from "@/components/demo/CashForecast";
import { ScenarioLab } from "@/components/demo/scenario-lab/ScenarioLab";
import type { DemoPersonaId } from "@/lib/contracts";
import { FundingStack } from "@/components/demo/FundingStack";
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { ApproveBurst, CountUpMoney, MorphFrame } from "@/components/motion";
import { ObligationsPanel } from "@/components/demo/ObligationsPanel";
import { PlanCard } from "@/components/demo/PlanCard";
import { StrategyComparison } from "@/components/demo/StrategyComparison";
import { StrategyExplanation } from "@/components/demo/explain";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import type { DemoAction } from "@/components/demo/state/types";
import type { AutopilotModel } from "@/components/demo/view-model/types";

/**
 * Autopilot layout.
 *
 * @param props - Autopilot model, the expense note, and a dispatcher.
 * @returns The section. It does not own scenario state.
 * Side effects: none beyond the click handlers.
 */
export function AutopilotSection({
  autopilot,
  emergencyNote,
  dispatch,
  scenario = null,
}: {
  autopilot: AutopilotModel;
  emergencyNote: string | null;
  dispatch: (action: DemoAction) => void;
  /** Live session identity. Absent on the fixture fallback, which must not preview. */
  scenario?: { personaId: DemoPersonaId; snapshotVersion: number } | null;
}) {
  return (
    <div className="space-y-5">
      {emergencyNote ? (
        <div className="rounded-2xl border border-copper/50 bg-copper/10 px-4 py-3" role="status">
          <p className="text-sm font-medium text-ink">Plan needs review</p>
          <p className="mt-1 text-sm text-muted">{emergencyNote}</p>
        </div>
      ) : null}
      {autopilot.banner ? (
        <div
          className="rounded-2xl border border-copper/40 bg-copper/10 px-4 py-4"
          role="status"
          aria-live="polite"
        >
          <p className={eyebrowClass}>Replanned</p>
          <h2 className="mt-2 max-w-3xl text-2xl font-semibold tracking-tight text-ink sm:text-[1.7rem]">
            {autopilot.banner.title}
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-muted">{autopilot.banner.body}</p>
          <MorphFrame className="mt-4 flex flex-wrap items-end gap-6">
            <div>
              <p className={eyebrowClass}>Before</p>
              <MoneyFigure
                amountCents={autopilot.banner.before?.amountCents ?? null}
                size="lg"
                tone="muted"
                label="Funding before the delay"
              />
            </div>
            <div>
              <p className={eyebrowClass}>After</p>
              <CountUpMoney
                amountCents={autopilot.banner.after?.amountCents ?? null}
                fromCents={autopilot.banner.before?.amountCents ?? null}
                size="lg"
                label="Funding after the delay"
              />
            </div>
          </MorphFrame>
        </div>
      ) : null}
      <header>
        <p className={eyebrowClass}>{autopilot.kicker}</p>
        <h2 className="mt-2 max-w-3xl text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem]">
          {autopilot.heading}
        </h2>
        <p className="mt-2 max-w-3xl text-sm text-muted">{autopilot.lede}</p>
      </header>
      <AccountGrid accounts={autopilot.accounts} />
      {scenario ? (
        <ScenarioLab
          personaId={scenario.personaId}
          snapshotVersion={scenario.snapshotVersion}
          layout="dashboard"
          chart={<CashForecast forecast={autopilot.forecast} />}
          aside={<AgentPanel autopilot={autopilot} />}
        />
      ) : (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,0.8fr)]">
          <CashForecast forecast={autopilot.forecast} />
          <AgentPanel autopilot={autopilot} />
        </div>
      )}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
        <ObligationsPanel rows={autopilot.obligations} total={autopilot.obligationsTotal} />
        <div className="flex flex-col gap-3">
          <section className={`${panelClass} relative p-4 sm:p-5`}>
            <ApproveBurst active={autopilot.recommendation.approved} />
            <p className={eyebrowClass}>Liquidity recommends</p>
            <h3 className="mt-2 text-lg font-semibold text-ink">
              {autopilot.recommendation.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {autopilot.recommendation.body}
            </p>
            <ul className="mt-3 space-y-1 text-sm text-ink">
              {autopilot.recommendation.checks.map((check) => (
                <li key={check}>{check}</li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                disabled={autopilot.recommendation.approveDisabled}
                onClick={() => dispatch({ type: "open-approval" })}
              >
                {autopilot.recommendation.approveLabel}
              </Button>
              <Button variant="secondary" onClick={() => dispatch({ type: "reject-plan" })}>
                Reject
              </Button>
              <Button
                variant="secondary"
                onClick={() => dispatch({ type: "ask", promptId: "late" })}
              >
                Ask why
              </Button>
            </div>
            {autopilot.recommendation.disabledReason ? (
              <p className="mt-2 text-sm text-copper">{autopilot.recommendation.disabledReason}</p>
            ) : null}
          </section>
          <FundingStack works={autopilot.works} pulse={autopilot.replanPulse} />
        </div>
      </div>
      <PlanCard autopilot={autopilot} />
      <StrategyComparison
        strategies={autopilot.strategies}
        highlightId={autopilot.creao.proposedCandidateId}
      />
      {autopilot.explanation ? (
        <StrategyExplanation
          comparison={autopilot.explanation}
          context={autopilot.explainContext}
        />
      ) : null}
    </div>
  );
}
