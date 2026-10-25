/**
 * @module
 * Illustrative tax for one simulated sale.
 *
 * Props are the engine summary. This component does not price a lot.
 * Server explainers can render it. They compute the summary with
 * `summarizeIllustrativeTax` in `lib/finance` and pass the result here.
 */
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { eyebrowClass } from "@/components/demo/chrome";

/** One sold lot, already priced. Cents are integers. Null means the engine withheld the figure. */
export interface TaxSummaryLot {
  lotId: string;
  symbol: string;
  acquiredOn: string;
  quantitySold: string;
  grossProceedsCents: number;
  basisAllocatedCents: number | null;
  realizedGainCents: number | null;
  longTerm: boolean | null;
  feesCents: number;
  estimatedTaxCents: number | null;
  selectionReason: string;
  settleOn?: string;
}

/** A lot that is close to the long-term date. The sentence is the engine's. */
export interface TaxSummaryInsight {
  lotId: string;
  sentence: string;
}

/**
 * Plain view of `IllustrativeTaxSummary`.
 * Field names match the finance helper so a server can pass the JSON through.
 */
export interface TaxSummaryModel {
  grossProceedsCents: number;
  basisAllocatedCents: number | null;
  shortTermGainCents: number | null;
  longTermGainCents: number | null;
  shortTermTaxCents: number | null;
  longTermTaxCents: number | null;
  estimatedTaxCents: number | null;
  feesCents: number;
  afterTaxNetCents: number | null;
  sizesToAfterTaxNet: boolean;
  lossOffsetWithinBucket: boolean;
  federalLongTermRate: number;
  federalShortTermRate: number;
  stateRate: number;
  longTermHoldingDays: number;
  disclaimer: string;
  lots: TaxSummaryLot[];
  nearLongTerm: TaxSummaryInsight[];
}

/**
 * Gross, basis, holding-period gain, tax, and after-tax cash.
 *
 * @param props - Engine summary and an optional heading.
 * @returns The figures and the lots that were sold. It does not submit an order.
 * Side effects: none.
 */
export function TaxSummary({
  summary,
  heading = "Illustrative tax",
}: {
  summary: TaxSummaryModel;
  heading?: string;
}) {
  const longPercent = percentLabel(summary.federalLongTermRate);
  const shortPercent = percentLabel(summary.federalShortTermRate);
  return (
    <div data-testid="tax-summary">
      <h4 className="text-sm font-semibold text-ink">{heading}</h4>
      <p className="mt-1 text-sm text-muted">{summary.disclaimer}</p>
      <p className="mt-1 text-sm text-muted">
        Federal long-term {longPercent}% · short-term {shortPercent}% · long-term after more than{" "}
        {summary.longTermHoldingDays} days
        {summary.stateRate === 0
          ? " · state tax not included"
          : ` · state ${percentLabel(summary.stateRate)}%`}
        .{" "}
        {summary.lossOffsetWithinBucket
          ? "Losses offset gains only inside the same holding-period bucket. A net loss is not a refund."
          : "Loss offset is off, so a loss does not reduce tax on another lot and is not a refund."}
      </p>
      <p className="mt-2 text-sm text-muted">
        {summary.sizesToAfterTaxNet
          ? "This sale is sized so after-tax net cash covers the need."
          : "This funding option credits gross proceeds. Illustrative tax is already inside the modeled cash cost. After-tax net cash is lower than the amount that fills the gap."}
      </p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Figure label="Gross proceeds" cents={summary.grossProceedsCents} />
        <Figure label="Cost basis" cents={summary.basisAllocatedCents} />
        <Figure label="Short-term gain" cents={summary.shortTermGainCents} />
        <Figure label="Long-term gain" cents={summary.longTermGainCents} />
        <Figure label="Estimated tax" cents={summary.estimatedTaxCents} />
        <Figure label="After-tax net cash" cents={summary.afterTaxNetCents} />
      </dl>
      {summary.nearLongTerm.length > 0 ? (
        <ul className="mt-3 space-y-1" data-testid="near-long-term">
          {summary.nearLongTerm.map((insight) => (
            <li key={insight.lotId} className="text-sm text-ink">
              {insight.sentence}
            </li>
          ))}
        </ul>
      ) : null}
      {summary.lots.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-muted">
                <th className="py-2 pr-3 font-medium">Lot</th>
                <th className="py-2 pr-3 font-medium">Acquired</th>
                <th className="py-2 pr-3 font-medium">Period</th>
                <th className="py-2 pr-3 font-medium">Gross</th>
                <th className="py-2 pr-3 font-medium">Basis</th>
                <th className="py-2 pr-3 font-medium">Gain</th>
                <th className="py-2 font-medium">Tax</th>
              </tr>
            </thead>
            <tbody>
              {summary.lots.map((row) => (
                <tr
                  key={`${row.lotId}-${row.quantitySold}`}
                  className="border-t border-line align-top"
                >
                  <td className="py-2 pr-3">
                    <span className="font-medium text-ink">
                      {row.symbol} · {row.lotId}
                    </span>
                    <span className="mt-1 block text-muted">{row.selectionReason}</span>
                  </td>
                  <td className="py-2 pr-3 font-mono tabular-nums">{row.acquiredOn}</td>
                  <td className="py-2 pr-3">
                    {row.longTerm === null
                      ? "Not computed"
                      : row.longTerm
                        ? "Long-term"
                        : "Short-term"}
                  </td>
                  <td className="py-2 pr-3">
                    <MoneyFigure amountCents={row.grossProceedsCents} size="sm" label="Gross" />
                  </td>
                  <td className="py-2 pr-3">
                    <MoneyFigure amountCents={row.basisAllocatedCents} size="sm" label="Basis" />
                  </td>
                  <td className="py-2 pr-3">
                    <MoneyFigure amountCents={row.realizedGainCents} size="sm" label="Gain" />
                  </td>
                  <td className="py-2">
                    <MoneyFigure amountCents={row.estimatedTaxCents} size="sm" label="Tax" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function Figure({ label, cents: amount }: { label: string; cents: number | null }) {
  return (
    <div>
      <dt className={eyebrowClass}>{label}</dt>
      <dd className="mt-1">
        <MoneyFigure amountCents={amount} size="sm" label={label} />
      </dd>
    </div>
  );
}

function percentLabel(rate: number): string {
  const scaled = Math.round(rate * 10_000) / 100;
  return Number.isInteger(scaled) ? String(scaled) : String(scaled);
}
