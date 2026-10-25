/**
 * @module
 * Activity, the audit trail. Frame 06, with honest execution status.
 */
import { Button } from "@/components/ui";
import { ActivityReplay } from "@/components/demo/activity";
import { AuditTimeline } from "@/components/demo/AuditTimeline";
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import type { DemoAction } from "@/components/demo/state/types";
import type { ActivityModel } from "@/components/demo/view-model/types";

/**
 * Activity layout.
 *
 * @param props - Activity model and a reset handler.
 * @returns The audit, the before/after diff, and proof of work.
 * Side effects: none beyond reset.
 */
export function ActivitySection({
  activity,
  dispatch,
  activityFeed = false,
}: {
  activity: ActivityModel;
  dispatch: (action: DemoAction) => void;
  /** When true, the stored-event feed and local replay are shown. */
  activityFeed?: boolean;
}) {
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={eyebrowClass}>Activity</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            Decision and audit events
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Scenario clock, not the wall clock. Denied rows stay. Reset starts a new log instead of
            deleting one.
          </p>
        </div>
        <Button variant="secondary" onClick={() => dispatch({ type: "reset" })}>
          Reset profile
        </Button>
      </header>
      {activityFeed ? <ActivityReplay /> : null}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
        <AuditTimeline rows={activity.rows} />
        <div className="space-y-3">
          <section className={`${panelClass} p-4 sm:p-5`}>
            <h3 className="text-sm font-semibold text-ink">Before / after</h3>
            <p className="mt-1 text-sm text-muted">{activity.diffNote}</p>
            <ul className="mt-3 space-y-3">
              {activity.diff.map((row) => (
                <li key={row.label} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-muted">{row.label}</span>
                  <span className="text-sm">
                    <MoneyFigure
                      amountCents={row.beforeCents}
                      size="sm"
                      label={`${row.label} before`}
                    />
                    <span className="px-2 text-muted">→</span>
                    <MoneyFigure
                      amountCents={row.afterCents}
                      size="sm"
                      label={`${row.label} after`}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className={`${panelClass} p-4 sm:p-5`}>
            <h3 className="text-sm font-semibold text-ink">Proof of work</h3>
            <dl className="mt-3 space-y-2">
              {activity.proof.map((item) => (
                <div key={item.label}>
                  <dt className={eyebrowClass}>{item.label}</dt>
                  <dd className="mt-1 break-all font-mono text-xs text-ink">{item.value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className={`${panelClass} p-4 sm:p-5`}>
            <h3 className="text-sm font-semibold text-ink">Baseline comparison</h3>
            <ul className="mt-3 space-y-3">
              {activity.baselines.map((baseline) => (
                <li key={baseline.id}>
                  <p className="text-sm font-medium text-ink">{baseline.title}</p>
                  <p className="text-sm text-muted">{baseline.detail}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
