/**
 * @module
 * Who may compute, explain, propose, approve, and execute.
 */
const ROWS = [
  [
    "Optimizer",
    "Computes cents, including illustrative federal tax on simulated sales. The demo shows estimatedCostCents. It does not approve or move money.",
  ],
  [
    "Claude",
    "May explain. May not propose, approve, or execute. Live when a key is verified. Otherwise the answer is a deterministic quotation of the plan.",
  ],
  [
    "CREAO",
    "May propose a recovery the engine must recompute. Live when a key and agent id are verified. Otherwise the chip stays pending or fixture.",
  ],
  ["Person", "Approves, rejects, or cancels. The only actor who can approve."],
  [
    "Gateway",
    "The only actor who can execute, and only after approval plus a live provider acknowledgement.",
  ],
  [
    "Provider",
    "A sandbox post needs a real acknowledgement. A missing credential stays not configured.",
  ],
] as const;

const LEGEND = [
  ["Fictional scenario", "Alex, Ishayu, and every dollar in the demo."],
  ["Real sandbox", "A Nessie acknowledgement, only when one exists."],
  [
    "Actual public observation",
    "A sourced quote when the market-data gate is open. Scenario marks stay labeled scenario.",
  ],
  ["Hypothetical", "Ishayu's home-equity line. It cannot fund a due date."],
] as const;

/**
 * Permission boundaries and the source legend.
 *
 * @returns Two lists.
 * Side effects: none.
 */
export function Boundaries() {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section aria-labelledby="boundary-heading">
        <h2 id="boundary-heading" className="text-2xl font-semibold tracking-tight text-ink">
          Boundaries
        </h2>
        <ul className="mt-4 space-y-3">
          {ROWS.map(([title, body]) => (
            <li key={title} className="rounded-2xl border border-line bg-surface p-4">
              <h3 className="text-sm font-semibold text-ink">{title}</h3>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="legend-heading">
        <h2 id="legend-heading" className="text-2xl font-semibold tracking-tight text-ink">
          Source legend
        </h2>
        <ul className="mt-4 space-y-3">
          {LEGEND.map(([title, body]) => (
            <li key={title} className="rounded-2xl border border-line bg-canvas p-4">
              <h3 className="text-sm font-semibold text-ink">{title}</h3>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
