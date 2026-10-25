/**
 * @module
 * Funding identity and the work rows that make it up.
 */
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { CountUpMoney, ThinkingTrail } from "@/components/motion";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { AutopilotModel } from "@/components/demo/view-model/types";
import { Badge } from "@/components/ui";

const TONE = {
  positive: "positive",
  risk: "risk",
  neutral: "neutral",
  danger: "danger",
} as const;

/**
 * Plan total and staged transfers.
 *
 * @param props - The autopilot slice.
 * @returns The funding card. Amounts come from the model.
 * Side effects: none.
 */
export function PlanCard({ autopilot }: { autopilot: AutopilotModel }) {
  return (
    <section className={`${panelClass} p-4 sm:p-5`} aria-labelledby="plan-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className={eyebrowClass}>{autopilot.planLabel}</p>
          <h3 id="plan-heading" className="mt-1 text-base font-semibold text-ink">
            Savings funding
          </h3>
        </div>
        <div data-testid="funding-total">
          <CountUpMoney
            amountCents={autopilot.net.amountCents}
            size="lg"
            label="Net savings contribution"
          />
        </div>
      </div>
      <ThinkingTrail
        active={autopilot.net.amountCents === null}
        label="Recomputing the funding plan"
        steps={[
          "The paycheck delay is recorded",
          "optimizeFunding is running",
          "The new total stays unpublished until it returns",
        ]}
      />
      <p className="mt-2 text-sm text-muted">{autopilot.net.note}</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        {autopilot.horizon.map((item) => (
          <div key={item.label} className="rounded-xl border border-line px-3 py-3">
            <dt className={eyebrowClass}>{item.label}</dt>
            <dd className="mt-2">
              <MoneyFigure amountCents={item.amount.amountCents} size="md" label={item.label} />
            </dd>
            <p className="mt-1 text-xs text-muted">{item.detail}</p>
          </div>
        ))}
      </dl>
      <ul className="mt-4 divide-y divide-line">
        {autopilot.works.map((work) => (
          <li
            key={work.id}
            className={`flex flex-wrap items-start justify-between gap-3 py-3 ${work.invalidated ? "opacity-60" : ""}`}
          >
            <div>
              <p className={eyebrowClass}>{work.code}</p>
              <p
                className={`mt-1 text-sm font-medium text-ink ${work.invalidated ? "line-through" : ""}`}
              >
                {work.title}
              </p>
              <p className="mt-1 text-sm text-muted">{work.detail}</p>
            </div>
            <div className="flex items-center gap-3">
              <Badge tone={TONE[work.tone]}>{work.statusLabel}</Badge>
              <MoneyFigure amountCents={work.amountCents} size="sm" label={work.title} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
