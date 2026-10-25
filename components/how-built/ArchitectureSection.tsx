/**
 * @module
 * How a click becomes a plan: surfaces, routes, the pure engine, and Convex.
 */
import { Reveal } from "@/components/how-built/Reveal";

const STEPS = [
  {
    kicker: "Surfaces",
    title: "Web app and extension",
    body: "Jeronimo's /demo is a group dinner for about ten at BJ's Restaurant & Brewhouse. Ishayu's Capital Studio is /demo?studio=ishayu: $40,000 of international tuition, borrowing against an asset. Your situation is a sandbox a judge can edit. The extension pairs with a one-time code, then asks what a purchase would do.",
  },
  {
    kicker: "Server",
    title: "Next.js routes",
    body: "The browser calls same-origin handlers. It does not import the engine.",
  },
  {
    kicker: "Decision",
    title: "optimizeFunding",
    body: "Pure TypeScript. Integer cents. It does not read the clock, so the same inputs return the same plan.",
  },
  {
    kicker: "Record",
    title: "Convex",
    body: "Sessions, stored plans, the audit, and pairing hashes. Jeronimo's dinner demo does not write them. Without a deployment URL, the same functions run in memory.",
  },
] as const;

const ROUTES = [
  [
    "POST /api/jeronimo/analyze",
    "Jeronimo's group dinner at BJ's Restaurant & Brewhouse. Read-only, on the server fixture.",
  ],
  [
    "POST /api/capital-studio",
    "Ishayu, at /demo?studio=ishayu. $40,000 of international tuition, borrowing against an asset. Returns the picture. It does not store a plan.",
  ],
  [
    "POST /api/custom/analyze",
    "Your situation, at /demo?studio=custom. A judge edits the books. The engine prices that picture and does not store a plan.",
  ],
  ["POST /api/purchase-impact", "The extension, after a pairing code. Read-only."],
  ["POST /api/plan", "Still runs the engine and storePlan for a session. /demo does not call it."],
] as const;

const ENGINE = [
  {
    title: "Inputs",
    body: "Accounts, tax lots, obligations, inflows, and policies, plus which bills to fund. Money is integer cents. Dates are YYYY-MM-DD, with no local-timezone shift.",
  },
  {
    title: "Candidates",
    body: "At most 25. Checking then savings, protected cash, savings then checking, specific-lot sales ordered by estimated tax, one approved existing line, and a few hybrids. That is the set we rank, not every possible plan.",
  },
  {
    title: "Constraints",
    body: "The protected lane skips inflows that are not verified. Hypothetical credit and property equity stay out. A sale that does not match a verified holding is refused before approval. The engine never calls a bank. Browser execute is rejected. A transfer is posted only after Nessie returns a live reference.",
  },
  {
    title: "Ranking",
    body: "Full coverage, then no policy violations, then lowest modeled cash cost in cents, then lower risk, then fewer actions, then a stable candidate id. Modeled cost includes illustrative federal tax on a simulated sale.",
  },
] as const;

const ADAPTERS = [
  ["Claude", "Explains the stored plan. Cannot choose it."],
  ["CREAO", "Proposes a recovery. The engine recomputes it."],
  ["Nessie", "Sandbox read and transfer. Posted only with a live reference."],
  ["Alpaca", "Daily bars for volatility, and only when the gate is open."],
] as const;

/**
 * The architecture half of `/how-built`.
 *
 * @returns The diagram, the four engine steps, and the route list.
 * Side effects: none.
 */
export function ArchitectureSection() {
  return (
    <section id="architecture" aria-labelledby="architecture-heading" className="scroll-mt-24">
      <Reveal>
        <h2
          id="architecture-heading"
          data-check-overlap=""
          className="font-serif text-3xl tracking-tight text-ink sm:text-4xl"
        >
          How a decision is made
        </h2>
        <p data-check-overlap="" className="mt-4 max-w-3xl text-base leading-relaxed text-muted">
          The browser never prices a plan. Jeronimo, Ishayu&apos;s Capital Studio, and Your
          situation call <code className="font-mono text-[0.95em] text-ink">optimizeFunding</code>{" "}
          and render what comes back. They do not store a plan. Claude and CREAO are separate
          routes. They can explain or propose. They cannot approve, and they cannot invent a cent.
        </p>
      </Reveal>

      <Reveal delay={0.05}>
        <figure className="mt-10" data-testid="architecture-diagram">
          <figcaption
            data-check-overlap=""
            className="font-mono text-xs uppercase tracking-[0.16em] text-forest"
          >
            From a click to a plan
          </figcaption>
          <ol className="mt-4 flex flex-col gap-3 xl:flex-row xl:items-stretch">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="flex min-w-0 flex-1 flex-col gap-3 xl:flex-row xl:items-center"
              >
                <article
                  className={`min-w-0 flex-1 rounded-2xl border p-4 ${
                    step.title === "optimizeFunding"
                      ? "border-forest bg-mint/40"
                      : "border-line bg-surface"
                  }`}
                >
                  <p
                    data-check-overlap=""
                    className="font-mono text-xs uppercase tracking-[0.14em] text-forest"
                  >
                    {step.kicker}
                  </p>
                  <h3
                    data-check-overlap=""
                    className="mt-2 font-serif text-xl tracking-tight text-ink"
                  >
                    {step.title}
                  </h3>
                  <p data-check-overlap="" className="mt-2 text-sm leading-relaxed text-muted">
                    {step.body}
                  </p>
                </article>
                {index < STEPS.length - 1 ? <FlowArrow /> : null}
              </li>
            ))}
          </ol>
          <div className="mt-4 rounded-2xl border border-dashed border-line bg-surface/80 p-4">
            <p
              data-check-overlap=""
              className="font-mono text-xs uppercase tracking-[0.14em] text-muted"
            >
              Called by routes, not by the engine
            </p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {ADAPTERS.map(([name, detail]) => (
                <li key={name} className="min-w-0">
                  <p data-check-overlap="" className="text-sm font-semibold text-ink">
                    {name}
                  </p>
                  <p data-check-overlap="" className="mt-1 text-sm leading-relaxed text-muted">
                    {detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </figure>
      </Reveal>

      <Reveal delay={0.08}>
        <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16">
          <div>
            <h3 data-check-overlap="" className="font-serif text-2xl tracking-tight text-ink">
              Same inputs, same plan
            </h3>
            <ol className="mt-5 space-y-5">
              {ENGINE.map((step, index) => (
                <li key={step.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
                  <span className="font-serif text-2xl tabular-nums text-forest" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <h4 data-check-overlap="" className="text-base font-semibold text-ink">
                      {step.title}
                    </h4>
                    <p data-check-overlap="" className="mt-1 text-sm leading-relaxed text-muted">
                      {step.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h3 data-check-overlap="" className="font-serif text-2xl tracking-tight text-ink">
              Where the demos call it
            </h3>
            <p data-check-overlap="" className="mt-4 text-sm leading-relaxed text-muted">
              The dollar amounts on the demos are return values from this function. They are not
              typed into the screen.
            </p>
            <ul className="mt-5 space-y-4">
              {ROUTES.map(([route, detail]) => (
                <li
                  key={route}
                  className="min-w-0 border-t border-line pt-4 first:border-t-0 first:pt-0"
                >
                  <p data-check-overlap="" className="font-mono text-sm text-ink">
                    {route}
                  </p>
                  <p data-check-overlap="" className="mt-1 text-sm leading-relaxed text-muted">
                    {detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/**
 * Chevron between diagram nodes. Points down when the nodes stack.
 *
 * @returns A decorative arrow.
 * Side effects: none.
 */
function FlowArrow() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mx-auto h-6 w-6 shrink-0 rotate-90 text-forest xl:mx-0 xl:rotate-0"
      aria-hidden="true"
    >
      <path
        d="M4 12h14M13 6l6 6-6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
