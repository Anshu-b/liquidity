/**
 * @module
 * The published Alex identities, rendered from the oracle rather than typed again.
 */
import { formatUsd, cents } from "@/lib/contracts";

/** Oracle cents the formula card prints. */
export interface FormulaFigures {
  obligationsCents: number;
  onTimeCents: number;
  earlyTopUpCents: number;
  afterPaycheckCents: number;
  delayedCents: number;
  horizonSavingsCents: number;
  horizonCheckingCents: number;
}

/**
 * Formula excerpt.
 *
 * @param props - Alex oracle figures.
 * @returns The identities the plan already fixed.
 * Side effects: none.
 */
export function FormulaCard({ figures }: { figures: FormulaFigures }) {
  const rows = [
    ["Obligations", figures.obligationsCents, "Rent + utilities + statement."],
    ["On-time savings", figures.onTimeCents, "Early top-up plus the post-paycheck remainder."],
    [
      "Early top-up",
      figures.earlyTopUpCents,
      "Minimum that must settle before the buffered rent date.",
    ],
    ["After paycheck", figures.afterPaycheckCents, "Remainder of the on-time identity."],
    ["Delayed savings", figures.delayedCents, "Payroll misses the statement. Plan stays feasible."],
    ["Horizon savings", figures.horizonSavingsCents, "Delayed oracle, after the savings draw."],
    ["Horizon checking", figures.horizonCheckingCents, "Delayed oracle low point. The floor."],
  ] as const;
  return (
    <section
      aria-labelledby="formula-heading"
      className="rounded-2xl border border-line bg-surface p-5"
    >
      <h2 id="formula-heading" className="text-2xl font-semibold tracking-tight text-ink">
        Published identities
      </h2>
      <p className="mt-2 text-sm text-muted">
        These rows are the Alex oracle. Capital Studio shows Jordan&apos;s estimatedCostCents from
        the engine. Jordan has no stored optimal-cost oracle.
      </p>
      <table className="mt-4 w-full text-left text-sm">
        <caption className="sr-only">Alex oracle identities</caption>
        <thead>
          <tr className="text-muted">
            <th className="py-2 font-medium">Identity</th>
            <th className="py-2 font-medium">Amount</th>
            <th className="py-2 font-medium">Meaning</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, amount, meaning]) => (
            <tr key={label} className="border-t border-line">
              <td className="py-2 pr-3 font-medium text-ink">{label}</td>
              <td className="py-2 pr-3 font-mono tabular-nums">{formatUsd(cents(amount))}</td>
              <td className="py-2 text-muted">{meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
