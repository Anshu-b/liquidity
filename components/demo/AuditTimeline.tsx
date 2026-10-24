/**
 * @module
 * Append-only activity list.
 */
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { AuditRowModel } from "@/components/demo/view-model/types";
import { Badge } from "@/components/ui";

/**
 * Audit rows, newest first.
 *
 * @param props - Display rows. The underlying log is not editable here.
 * @returns A list with actor, time, and allowed or denied.
 * Side effects: none.
 */
export function AuditTimeline({ rows }: { rows: AuditRowModel[] }) {
  return (
    <section className={`${panelClass} p-4 sm:p-5`} aria-labelledby="audit-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="audit-heading" className="text-base font-semibold text-ink">
          Activity
        </h3>
        <p className={eyebrowClass}>Append-only · newest first</p>
      </div>
      <ol className="mt-4 space-y-4" data-testid="audit-log">
        {rows.length === 0 ? (
          <li className="text-sm text-muted">
            No events yet. A scenario injection or an approval appends a row. Reset starts a new
            session instead of deleting this log.
          </li>
        ) : null}
        {rows.map((row) => (
          <li key={row.id} className="grid grid-cols-[auto_1fr] gap-3">
            <span
              aria-hidden="true"
              className={`mt-1.5 h-2.5 w-2.5 rounded-full ${row.allowed ? "bg-forest" : "bg-copper"}`}
            />
            <div>
              <p className="font-mono text-[11px] text-muted">
                {row.timeLabel} · {row.actor} · {row.reasonCode}
              </p>
              <h4 className="mt-1 text-sm font-semibold text-ink">{row.title}</h4>
              <p className="mt-1 text-sm text-muted">{row.detail}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {row.badges.map((badge) => (
                  <Badge key={badge} tone={row.allowed ? "positive" : "risk"}>
                    {badge}
                  </Badge>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
