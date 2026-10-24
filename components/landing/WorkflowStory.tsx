/**
 * @module
 * Three-step product story.
 */
const STEPS = [
  {
    index: "01",
    title: "See all your capital",
    body: "Checking, savings, cards, investments, crypto, and property in one view. Every number is tagged with where it came from.",
  },
  {
    index: "02",
    title: "Plan ahead",
    body: "A forecast of every bill and paycheck, with funding plans that hold reserve floors and look past month-end.",
  },
  {
    index: "03",
    title: "Move with permission",
    body: "Nothing moves until you approve. Every proposal, approval, and denial lands in an append-only audit trail.",
  },
] as const;

/**
 * How it works.
 *
 * @returns Three static steps.
 * Side effects: none.
 */
export function WorkflowStory() {
  return (
    <section
      id="how-it-works"
      className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6 lg:py-20"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">How it works</p>
      <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
        Budgeting apps show where money went. Liquidity decides where it should come from.
      </h2>
      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {STEPS.map((step) => (
          <li key={step.index} className="rounded-2xl border border-line bg-surface p-5">
            <p className="font-mono text-sm text-forest">{step.index}</p>
            <h3 className="mt-3 text-lg font-semibold text-ink">{step.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
