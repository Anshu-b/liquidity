/**
 * @module
 * Who the demo is for, and what Liquidity is not.
 */
const QUESTIONS = [
  {
    question: "Is Liquidity a lender?",
    answer:
      "No. Liquidity does not originate loans or take a credit offer. A hypothetical facility is labeled and cannot enter a feasible plan.",
  },
  {
    question: "Does it give tax advice?",
    answer:
      "No. Tax is not computed in this demo. When a later engine publishes an illustrative estimate, it will show the assumption. Deferring a sale is not the same as avoiding tax.",
  },
  {
    question: "Is it a brokerage?",
    answer:
      "No. Liquidity does not place securities orders. Sales in the demo are not sent anywhere.",
  },
] as const;

/**
 * Audience note and FAQ.
 *
 * @returns The designed-for copy and three answers.
 * Side effects: none.
 */
export function AudienceFaq() {
  return (
    <section className="mx-auto grid w-full max-w-[1280px] gap-10 px-4 py-8 sm:px-6 lg:grid-cols-2 lg:py-12">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">Designed for</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Students and early-career professionals with more than one pile of money.
        </h2>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          Internship or early-career income that does not line up with rent and card due dates. A
          card, some savings, maybe a taxable brokerage account. Liquidity is meant to coordinate
          them so a statement does not force an unnecessary sale, revolving interest, or a floor
          breach.
        </p>
      </div>
      <div>
        <h2 className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">FAQ</h2>
        <dl className="mt-4 divide-y divide-line">
          {QUESTIONS.map((item) => (
            <div key={item.question} className="py-4">
              <dt className="text-sm font-semibold text-ink">{item.question}</dt>
              <dd className="mt-2 text-sm leading-relaxed text-muted">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
