/**
 * @module
 * Jordan's capital studio. Frame 07, with unpublished costs left unpublished.
 */
"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui";
import { AssetPanel } from "@/components/demo/AssetPanel";
import { LiquidationComparison } from "@/components/demo/LiquidationComparison";
import { PortfolioGuardrails } from "@/components/demo/PortfolioGuardrails";
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { CountUpMoney } from "@/components/motion";
import { PortfolioBreakdownPanel } from "@/components/demo/portfolio/PortfolioBreakdownPanel";
import { StrategyComparison } from "@/components/demo/StrategyComparison";
import { StrategyExplanation } from "@/components/demo/explain";
import { ValuationBadge } from "@/components/demo/ValuationBadge";
import { ScenarioLab } from "@/components/demo/scenario-lab/ScenarioLab";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import type { DemoAction } from "@/components/demo/state/types";
import type { CapitalModel } from "@/components/demo/view-model/types";
import type { TaxSummaryModel } from "@/components/demo/portfolio/TaxSummary";
import type { DemoPersonaId } from "@/lib/contracts";

/**
 * Capital Studio layout.
 *
 * @param props - Capital model and dispatcher. Editing inputs marks them dirty.
 * @returns The section. It does not price a strategy.
 * Side effects: none beyond the input handlers.
 */
export function CapitalStudioSection({
  capital,
  dispatch,
  liquidation,
  scenario = null,
}: {
  capital: CapitalModel;
  scenario?: { personaId: DemoPersonaId; snapshotVersion: number } | null;
  dispatch: (action: DemoAction) => void;
  /** Session fields for the modeled sale panel. Omitted only when the screen has no persona. */
  liquidation?: {
    personaId: DemoPersonaId;
    snapshotVersion: number;
    netCashNeedCents: number;
  };
}) {
  const [saleTax, setSaleTax] = useState<Readonly<Record<string, TaxSummaryModel>>>({});
  const rememberSaleTax = useCallback((taxes: Readonly<Record<string, TaxSummaryModel>>) => {
    setSaleTax(taxes);
  }, []);
  const studio = (
    <div className="grid gap-5 lg:grid-cols-[minmax(16rem,0.72fr)_minmax(0,1.4fr)]">
      <AssetPanel assets={capital.assets} />
      <div className="space-y-5">
        <header className={`${panelClass} p-5 sm:p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={eyebrowClass}>Capital Studio · Scenario B</p>
            {capital.valuation ? (
              <ValuationBadge method={capital.valuation.method} date={capital.valuation.date} />
            ) : null}
          </div>
          <h2 className="mt-3 max-w-xl text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl">
            {capital.heading}
          </h2>
          <p className="mt-3 text-sm text-muted">
            As of {capital.asOfLabel}. {capital.dirtyNote} {capital.recommendedLabel}
          </p>
          <form
            className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
            onSubmit={(event) => event.preventDefault()}
          >
            <label className="text-sm">
              <span className={eyebrowClass}>Amount (dollars)</span>
              <input
                className="mt-1 w-full rounded-xl border border-line bg-canvas px-3 py-2 font-mono tabular-nums"
                inputMode="decimal"
                aria-label="Funding amount in dollars"
                value={capital.amountCents / 100}
                onChange={(event) => {
                  const dollars = Number(event.target.value);
                  if (!Number.isFinite(dollars)) {
                    return;
                  }
                  dispatch({
                    type: "edit-jordan",
                    patch: { amountCents: Math.round(dollars * 100) },
                  });
                }}
              />
            </label>
            <label className="text-sm">
              <span className={eyebrowClass}>Horizon</span>
              <select
                className="mt-1 w-full rounded-xl border border-line bg-canvas px-3 py-2"
                aria-label="Horizon in days"
                value={capital.horizonDays}
                onChange={(event) => {
                  const horizonDays = event.target.value === "180" ? 180 : 60;
                  dispatch({ type: "edit-jordan", patch: { horizonDays } });
                }}
              >
                <option value={60}>60 days</option>
                <option value={180}>180 days</option>
              </select>
            </label>
            <label className="text-sm">
              <span className={eyebrowClass}>Repayment months</span>
              <input
                className="mt-1 w-full rounded-xl border border-line bg-canvas px-3 py-2 font-mono tabular-nums"
                inputMode="numeric"
                aria-label="Repayment months"
                value={capital.repaymentMonths}
                onChange={(event) => {
                  const months = Number(event.target.value);
                  if (!Number.isFinite(months)) {
                    return;
                  }
                  dispatch({
                    type: "edit-jordan",
                    patch: { repaymentMonths: Math.max(1, Math.round(months)) },
                  });
                }}
              />
            </label>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                checked={capital.keepFloors}
                onChange={(event) =>
                  dispatch({ type: "edit-jordan", patch: { keepFloors: event.target.checked } })
                }
              />
              Keep reserve floors
            </label>
          </form>
        </header>
        {liquidation ? (
          <PortfolioBreakdownPanel
            personaId={liquidation.personaId}
            snapshotVersion={liquidation.snapshotVersion}
            horizonDays={capital.horizonDays}
            amountCents={capital.amountCents}
            repaymentMonths={capital.repaymentMonths}
            keepFloors={capital.keepFloors}
            marketDrop={capital.stress.active}
            onSaleTax={rememberSaleTax}
          />
        ) : null}
        <StrategyComparison strategies={capital.strategies} heading="Ways to fund the need" />
        {capital.explanation ? (
          <StrategyExplanation
            comparison={capital.explanation}
            context={capital.explainContext}
            saleTax={saleTax}
          />
        ) : null}
        {capital.guardrails ? (
          <PortfolioGuardrails guardrails={capital.guardrails} dispatch={dispatch} />
        ) : null}
        <section className={`${panelClass} p-4 sm:p-5`}>
          <h3 className="text-base font-semibold text-ink">Common comparison</h3>
          <p className="mt-1 text-sm text-muted">
            When the engine publishes a cash cost, illustrative federal tax on a sale is already
            inside it. Tax drag repeats that component. It is not a second charge. Principal on a
            draw would remain owed, and collateral would move with the market.
          </p>
          <table className="mt-4 w-full text-left text-sm">
            <thead>
              <tr className="text-muted">
                <th className="py-2 font-medium">Strategy</th>
                <th className="py-2 font-medium">Cash cost</th>
                <th className="py-2 font-medium">Tax drag (included)</th>
                <th className="py-2 font-medium">Risk</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {capital.comparison.map((row) => (
                <tr key={row.id} className="border-t border-line align-top">
                  <td className="py-3 pr-3 font-medium text-ink">{row.strategy}</td>
                  <td className="py-3 pr-3">
                    <MoneyFigure
                      amountCents={row.cost.amountCents}
                      size="sm"
                      label={`${row.strategy} cost`}
                    />
                  </td>
                  <td className="py-3 pr-3">
                    {row.taxDragCents === null ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <MoneyFigure
                        amountCents={row.taxDragCents}
                        size="sm"
                        label={`${row.strategy} tax drag`}
                      />
                    )}
                  </td>
                  <td className="py-3 pr-3 text-muted">{row.risk}</td>
                  <td className="py-3 text-muted">{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-copper" data-testid="heloc-excluded">
            {capital.helocLabel}
          </p>
          <div className="mt-4 border-t border-line pt-4" data-testid="safe-to-spend">
            <p className={eyebrowClass}>Safe to spend</p>
            <div className="mt-2">
              <CountUpMoney
                amountCents={capital.safeToSpend.amountCents}
                size="md"
                label="Safe to spend"
              />
            </div>
            <p className="mt-2 text-sm text-muted">{capital.safeToSpend.note}</p>
          </div>
        </section>
        <section className={`${panelClass} p-4 sm:p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-ink">Stress · 25% market drop</h3>
            <Button
              variant={capital.stress.active ? "primary" : "secondary"}
              onClick={() => dispatch({ type: "toggle-market-drop" })}
            >
              {capital.stress.active ? "Clear 25% drop" : "Simulate 25% market drop"}
            </Button>
          </div>
          <p className="mt-2 text-sm text-muted">{capital.stress.note}</p>
          {capital.stress.active ? (
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <dt className={eyebrowClass}>Eligible portfolio</dt>
                <dd className="mt-1 text-sm text-ink">
                  <MoneyFigure
                    amountCents={capital.stress.securitiesBefore}
                    size="sm"
                    label="Securities before"
                  />
                  <span className="px-2 text-muted">→</span>
                  <MoneyFigure
                    amountCents={capital.stress.securitiesAfter}
                    size="sm"
                    label="Securities after"
                  />
                </dd>
              </div>
              <div>
                <dt className={eyebrowClass}>Illustrative LTV if the full need is drawn</dt>
                <dd className="mt-1 font-mono text-sm tabular-nums text-ink">
                  {capital.stress.ltvBeforeLabel} → {capital.stress.ltvAfterLabel}
                </dd>
              </div>
              <div>
                <dt className={eyebrowClass}>Borrowing capacity</dt>
                <dd className="mt-1 text-sm">
                  <MoneyFigure
                    amountCents={capital.stress.borrowingBefore}
                    size="sm"
                    label="Capacity before"
                  />
                  <span className="px-2 text-muted">→</span>
                  <MoneyFigure
                    amountCents={capital.stress.borrowingAfter}
                    size="sm"
                    label="Capacity after"
                  />
                </dd>
              </div>
              <div>
                <dt className={eyebrowClass}>Headroom to {capital.stress.thresholdLabel}</dt>
                <dd className="mt-1">
                  <MoneyFigure
                    amountCents={capital.stress.headroomAfter}
                    size="sm"
                    label="Headroom after the drop"
                  />
                </dd>
              </div>
            </dl>
          ) : null}
          <p className="mt-3 text-sm text-muted">{capital.stress.rankNote}</p>
        </section>
        {liquidation ? (
          <LiquidationComparison
            personaId={liquidation.personaId}
            snapshotVersion={liquidation.snapshotVersion}
            netCashNeedCents={liquidation.netCashNeedCents}
          />
        ) : null}
        <div>
          <Button
            variant="secondary"
            onClick={() => dispatch({ type: "ask", promptId: capital.askPromptId })}
          >
            Ask why
          </Button>
        </div>
      </div>
    </div>
  );
  if (!scenario) return studio;
  return (
    <div className="space-y-5">
      <ScenarioLab
        personaId={scenario.personaId}
        snapshotVersion={scenario.snapshotVersion}
        layout="panel"
      />
      {studio}
    </div>
  );
}
