/**
 * @module
 * Who may compute, explain, propose, approve, and execute.
 */
const ROWS = [
  ["Optimizer", "Computes cents. Not running in this build. The UI shows the oracle instead."],
  ["Claude", "May explain. May not propose, approve, or execute. Not configured."],
  [
    "CREAO",
    "May propose a recovery the engine must recompute. Not configured. The chip stays pending.",
  ],
  ["Person", "Approves, rejects, or cancels. The only actor who can approve."],
  ["Gateway", "The only actor who can execute, and only after approval. Withheld here."],
  ["Provider", "Confirms a sandbox post. No provider has confirmed anything."],
] as const;

const LEGEND = [
  ["Fictional scenario", "Alex, Jordan, and every dollar in the demo."],
  ["Real sandbox", "Would be a Nessie acknowledgement. There is none."],
  ["Actual public observation", "Would be a sourced index or quote. There is none."],
  ["Hypothetical", "Jordan's home-equity line. It cannot fund a due date."],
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
