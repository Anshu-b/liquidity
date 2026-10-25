/**
 * @module
 * Collapsible what-if panel.
 * Draft controls call the read-only preview. They do not store a plan.
 */
"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { cents, formatUsd } from "@/lib/contracts";
import type { DemoPersonaId, ScenarioPreviewResponse } from "@/lib/contracts";
import { Button } from "@/components/ui";
import { CountUpMoney, MorphFrame, StaggerItem, StaggerList } from "@/components/motion";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import { FinancialTimeline } from "@/components/demo/timeline/FinancialTimeline";
import {
  useScenarioPreview,
  type ScenarioPreviewState,
} from "@/components/demo/scenario-lab/useScenarioPreview";

const INPUT_CLASS =
  "mt-1 w-full rounded-xl border border-line bg-canvas px-3 py-2 font-mono text-sm tabular-nums text-ink";

/**
 * What-if controls, and on Autopilot the chart cell they replace.
 *
 * @param props - Live persona and snapshot counter. `chart` is the stored forecast shown until a preview arrives.
 * @returns The collapsed or open lab. Dashboard layout also returns the chart grid.
 * Side effects: `POST /api/scenario-preview` only while the panel is open.
 */
export function ScenarioLab({
  personaId,
  snapshotVersion,
  layout,
  chart = null,
  aside = null,
}: {
  personaId: DemoPersonaId;
  snapshotVersion: number;
  /** `dashboard` swaps the chart cell. `panel` draws the timeline inside the lab. */
  layout: "dashboard" | "panel";
  /** Shown until the first preview. Autopilot passes the stored forecast. */
  chart?: ReactNode;
  aside?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const state = useScenarioPreview({ enabled: open, personaId, snapshotVersion });
  const timeline = state.preview ? (
    <FinancialTimeline
      impact={state.preview}
      account={state.draft.account}
      onAccount={(account) => state.setDraft((current) => ({ ...current, account }))}
      busy={state.status === "loading"}
    />
  ) : null;

  return (
    <div className="space-y-3">
      <section
        className={`${panelClass} p-4 sm:p-5`}
        data-testid="scenario-lab"
        aria-labelledby="scenario-lab-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-forest">Draft</p>
            <h3 id="scenario-lab-heading" className="mt-1 text-lg font-semibold text-ink">
              What if?
            </h3>
          </div>
          <Button
            variant="secondary"
            aria-expanded={open}
            data-testid="scenario-lab-toggle"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Hide the what-if" : "Explore a financial what-if"}
          </Button>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          A draft preview. It does not replace the stored recommendation, move money, or change the
          seed until you use the stress-test menu.
        </p>
        {open ? (
          <LabControls personaId={personaId} state={state} snapshotVersion={snapshotVersion} />
        ) : null}
        {open && layout === "panel" ? (
          <div className="mt-4">
            {timeline ?? <PreviewWait status={state.status} error={state.error} />}
          </div>
        ) : null}
      </section>
      {layout === "dashboard" ? (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,0.8fr)]">
          {timeline ?? chart}
          {aside}
        </div>
      ) : null}
    </div>
  );
}

function LabControls({
  personaId,
  state,
  snapshotVersion,
}: {
  personaId: DemoPersonaId;
  state: ScenarioPreviewState;
  snapshotVersion: number;
}) {
  const { draft, setDraft, preview, status, error } = state;
  const seedFloor = preview?.reserves.baselineCheckingFloorCents ?? 100_000;
  const floorCents = draft.checkingFloorCents ?? seedFloor;
  const asOf = preview?.asOfDate ?? "";
  const lastDate = asOf ? shiftIsoDate(asOf, draft.horizon) : "";

  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted" role="status" data-testid="scenario-status">
        {status === "loading"
          ? "Computing this draft with the finance engine."
          : status === "error"
            ? "The preview failed. The last successful chart is unchanged."
            : preview
              ? `Preview for snapshot v${preview.snapshotVersion}. The screen is on v${snapshotVersion}.`
              : "Waiting for the finance engine."}
      </p>
      {error ? (
        <p
          className="rounded-xl border border-copper/40 bg-copper/10 px-3 py-2 text-sm text-ink"
          role="alert"
          data-testid="scenario-error"
        >
          {error}
        </p>
      ) : null}
      <fieldset>
        <legend className={eyebrowClass}>Horizon</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {([7, 30, 60] as const).map((days) => (
            <label
              key={days}
              className={`cursor-pointer rounded-full px-3 py-1 text-sm ${
                draft.horizon === days ? "bg-forest text-canvas" : "border border-line text-ink"
              }`}
            >
              <input
                type="radio"
                name="preview-horizon"
                className="sr-only"
                checked={draft.horizon === days}
                data-testid={`horizon-${days}`}
                onChange={() => setDraft((current) => ({ ...current, horizon: days }))}
              />
              {days} days
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {personaId === "alex" ? (
          <label className="text-sm text-ink">
            <span className={eyebrowClass}>Payroll delay ({draft.payrollDays} days)</span>
            <input
              className="mt-2 w-full accent-forest"
              type="range"
              min={0}
              max={14}
              step={1}
              value={draft.payrollDays}
              data-testid="payroll-delay"
              aria-valuemin={0}
              aria-valuemax={14}
              aria-valuenow={draft.payrollDays}
              onChange={(event) =>
                setDraft((current) => ({ ...current, payrollDays: Number(event.target.value) }))
              }
            />
          </label>
        ) : null}
        {personaId === "alex" ? (
          <label className="text-sm text-ink">
            <span className={eyebrowClass}>
              Checking reserve ({formatUsd(cents(floorCents))}
              {draft.checkingFloorCents === null ? ", seed" : ""})
            </span>
            <input
              className="mt-2 w-full accent-forest"
              type="range"
              min={50_000}
              max={300_000}
              step={1_000}
              value={floorCents}
              data-testid="checking-floor"
              aria-valuemin={50000}
              aria-valuemax={300000}
              aria-valuenow={floorCents}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  checkingFloorCents: Number(event.target.value),
                }))
              }
            />
          </label>
        ) : null}
        <label className="text-sm text-ink">
          <span className={eyebrowClass}>Proposed expense (dollars)</span>
          <input
            className={INPUT_CLASS}
            type="number"
            min={0}
            max={6000}
            step={1}
            inputMode="numeric"
            value={draft.expenseCents / 100}
            data-testid="expense-amount"
            onChange={(event) => {
              const dollars = Number(event.target.value);
              const next = Number.isFinite(dollars) ? Math.round(dollars * 100) : 0;
              setDraft((current) => ({
                ...current,
                expenseCents: Math.min(600_000, Math.max(0, next)),
              }));
            }}
          />
        </label>
        <label className="text-sm text-ink">
          <span className={eyebrowClass}>Expense date</span>
          <input
            className={INPUT_CLASS}
            type="date"
            value={draft.expenseDate}
            min={asOf || undefined}
            max={lastDate || undefined}
            data-testid="expense-date"
            onChange={(event) =>
              setDraft((current) => ({ ...current, expenseDate: event.target.value }))
            }
          />
        </label>
        {personaId === "jordan" ? (
          <label className="text-sm text-ink">
            <span className={eyebrowClass}>Asset-price stress</span>
            <select
              className={INPUT_CLASS}
              value={String(draft.stress)}
              data-testid="market-stress"
              onChange={(event) => {
                const next = STRESS[event.target.value];
                if (next === undefined) return;
                setDraft((current) => ({ ...current, stress: next }));
              }}
            >
              <option value="0">No extra stress</option>
              <option value="0.1">10%</option>
              <option value="0.2">20%</option>
              <option value="0.3">30%</option>
            </select>
          </label>
        ) : null}
        {personaId === "jordan" ? (
          <div className="text-sm text-ink">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.apr !== null}
                data-testid="apr-opt-in"
                onChange={(event) =>
                  setDraft((current) => ({ ...current, apr: event.target.checked ? 0.095 : null }))
                }
              />
              <span>Set a borrowing APR on accounts that already have one</span>
            </label>
            {draft.apr !== null ? (
              <label className="mt-2 block">
                <span className={eyebrowClass}>Decimal annual rate</span>
                <input
                  className={INPUT_CLASS}
                  type="number"
                  min={0}
                  max={1}
                  step={0.001}
                  value={draft.apr}
                  data-testid="borrowing-apr"
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setDraft((current) => ({
                      ...current,
                      apr: Number.isFinite(next) ? next : current.apr,
                    }));
                  }}
                />
              </label>
            ) : (
              <p className="mt-2 text-xs text-muted">
                0.095 is 9.5%. This does not open a new credit facility.
              </p>
            )}
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button data-testid="scenario-analyze" onClick={state.analyze}>
          Analyze
        </Button>
        <Button variant="secondary" data-testid="scenario-reset" onClick={state.reset}>
          Reset to seed
        </Button>
      </div>
      {preview ? <Comparison preview={preview} /> : null}
    </div>
  );
}

function Comparison({ preview }: { preview: ScenarioPreviewResponse }) {
  const comparison = preview.comparison;
  return (
    <MorphFrame>
      <div className="grid gap-4 border-t border-line pt-4 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <div>
          <p className={eyebrowClass}>Hypothetical funding</p>
          <div data-testid="scenario-funding">
            <CountUpMoney
              amountCents={comparison.hypotheticalRaisedCents}
              label="Hypothetical non-checking funding"
              size="lg"
            />
          </div>
          <p className="mt-1 text-xs text-muted">
            Baseline preview {figure(comparison.baselineRaisedCents)}. This is not the stored plan.
          </p>
        </div>
        <StaggerList className="grid gap-2 sm:grid-cols-2">
          <Fact
            label="Baseline reserve headroom"
            value={figure(comparison.baselineReserveHeadroomCents)}
          />
          <Fact
            label="New reserve headroom"
            value={figure(comparison.hypotheticalReserveHeadroomCents)}
          />
          <Fact label="Bills covered, baseline" value={yesNo(comparison.billsCoveredBaseline)} />
          <Fact
            label="Bills covered, disrupted"
            value={yesNo(comparison.billsCoveredHypothetical)}
          />
          <Fact label="Bills covered, optimized" value={yesNo(comparison.billsCoveredOptimized)} />
          <Fact
            label="Incremental funding"
            value={figure(comparison.incrementalFundingNeededCents)}
          />
          <Fact label="Estimated cost" value={figure(comparison.estimatedCostCents)} />
          <Fact
            label="First potential shortfall"
            value={comparison.firstPotentialShortfallOn ?? "None in this window"}
          />
        </StaggerList>
      </div>
      <p className="mt-3 text-sm text-ink">
        {comparison.policyViolations.length === 0
          ? "No policy violations on these lanes."
          : `Policy violations: ${comparison.policyViolations.join(", ")}.`}
      </p>
      {preview.assumptions.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs text-muted">
          {preview.assumptions.map((item) => (
            <li key={item.id}>
              {item.label} ({item.verification})
            </li>
          ))}
        </ul>
      ) : null}
      {preview.warnings.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs text-copper">
          {preview.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
      {preview.clamps.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs text-muted">
          {preview.clamps.map((clamp) => (
            <li key={`${clamp.field}-${String(clamp.applied)}`}>
              {clamp.field} requested {String(clamp.requested)}, applied {String(clamp.applied)}.
            </li>
          ))}
        </ul>
      ) : null}
      <details className="mt-3 text-sm text-muted">
        <summary className={`${eyebrowClass} cursor-pointer`}>What these words mean</summary>
        <ul className="mt-2 space-y-1 text-xs">
          <li>Reserve headroom is the lowest checking close minus that lane&apos;s floor.</li>
          <li>A payment buffer is the policy&apos;s business-day lead before a due date.</li>
          <li>Pending paychecks stay expected. They are not confirmed cash.</li>
          <li>A conditional forecast depends on income that has not arrived.</li>
          <li>Safe to spend on Capital Studio is the protected-lane figure, not this draft.</li>
        </ul>
      </details>
    </MorphFrame>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <StaggerItem className="rounded-xl border border-line bg-canvas px-3 py-2">
      <p className={eyebrowClass}>{label}</p>
      <p className="mt-1 font-mono text-sm tabular-nums text-ink">{value}</p>
    </StaggerItem>
  );
}

function PreviewWait({
  status,
  error,
}: {
  status: ScenarioPreviewState["status"];
  error: string | null;
}) {
  return (
    <p className="text-sm text-muted" role="status">
      {error ??
        (status === "loading"
          ? "Computing the three-lane forecast."
          : "The forecast appears when the engine returns.")}
    </p>
  );
}

function figure(amount: number | null): string {
  return amount === null ? "Not computed" : formatUsd(cents(amount));
}

function yesNo(value: boolean | null): string {
  if (value === null) return "Not computed";
  return value ? "Covered" : "Not covered";
}

const STRESS: Record<string, 0 | 0.1 | 0.2 | 0.3> = {
  "0": 0,
  "0.1": 0.1,
  "0.2": 0.2,
  "0.3": 0.3,
};

/**
 * Adds calendar days to a scenario date.
 *
 * @param iso - `YYYY-MM-DD`.
 * @param days - Whole days. May be zero.
 * @returns The shifted scenario date. Invalid input is returned unchanged.
 * Side effects: none.
 */
function shiftIsoDate(iso: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
