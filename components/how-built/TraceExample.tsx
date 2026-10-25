/**
 * @module
 * One fixture audit trace. The ids match the demo's local session, not a provider.
 */
import {
  ALEX_PLAN_V1_ID,
  ALEX_PLAN_V2_ID,
  FIXTURE_SESSION_ID,
  fixtureFingerprint,
} from "@/components/demo/view-model/ids";

/**
 * Golden-path trace as it exists in the local reducer.
 *
 * @returns A short ordered list with matching ids.
 * Side effects: none.
 */
export function TraceExample() {
  const before = fixtureFingerprint([ALEX_PLAN_V1_ID, "on-time"]);
  const after = fixtureFingerprint([ALEX_PLAN_V2_ID, "payroll-delayed"]);
  const rows = [
    {
      title: "Session created",
      detail: `session ${FIXTURE_SESSION_ID}. No cookie secret is stored in the page.`,
    },
    {
      title: "Plan v1 computed",
      detail: `${ALEX_PLAN_V1_ID} · fingerprint ${before}`,
    },
    {
      title: "Payroll delayed",
      detail: `Invalidates ${before}. Proposes ${ALEX_PLAN_V2_ID} · fingerprint ${after}.`,
    },
    {
      title: "CREAO not sent",
      detail:
        "reason CREAO_NOT_CONFIGURED. This fixture trace stored no live acknowledgement. A configured key can still run.",
    },
    {
      title: "User approved, gateway withheld",
      detail:
        "reason NESSIE_NOT_CONFIGURED. This fixture trace stored no live acknowledgement. Work is not POSTED.",
    },
  ];
  return (
    <section aria-labelledby="trace-heading">
      <h2 id="trace-heading" className="text-2xl font-semibold tracking-tight text-ink">
        One audit trace
      </h2>
      <p className="mt-2 max-w-3xl text-sm text-muted">
        These ids are fixture fingerprints for the offline reducer. They match the Activity panel
        after the presenter delays payroll and approves. They are not bank references. The reason
        codes mean no live acknowledgement was stored on that path.
      </p>
      <ol className="mt-4 space-y-3">
        {rows.map((row, index) => (
          <li key={row.title} className="rounded-2xl border border-line bg-surface p-4">
            <p className="font-mono text-[11px] text-muted">0{index + 1}</p>
            <h3 className="mt-1 text-sm font-semibold text-ink">{row.title}</h3>
            <p className="mt-1 font-mono text-xs leading-relaxed text-muted">{row.detail}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
