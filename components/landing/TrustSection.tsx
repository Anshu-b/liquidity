/**
 * @module
 * Safety claims that are true of this prototype.
 */
const POINTS = [
  {
    title: "No real transactions in the public demo",
    body: "Fictional personas only. Simulated movements are labeled simulated. A missing credential stays “not configured.”",
  },
  {
    title: "Every action needs your approval",
    body: "Only a person can approve. Only a server gateway can execute. Approval records the decision; the public demo never moves money. A missing credential stays not configured.",
  },
  {
    title: "Every decision is auditable",
    body: "Approvals, denials, and the reason sit beside the numbers they refer to. The log is append-only.",
  },
] as const;

/**
 * Safety band.
 *
 * @returns Three assurances. None of them claim a live sponsor integration.
 * Side effects: none.
 */
export function TrustSection() {
  return (
    <section
      className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6"
      aria-labelledby="safety-heading"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        Safety by design
      </p>
      <h2
        id="safety-heading"
        className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-ink sm:text-4xl"
      >
        Models explain. Deterministic code decides. You approve.
      </h2>
      <ul className="mt-8 grid gap-4 md:grid-cols-3">
        {POINTS.map((point) => (
          <li key={point.title} className="rounded-2xl border border-line bg-canvas p-5">
            <h3 className="text-base font-semibold text-ink">{point.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{point.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
