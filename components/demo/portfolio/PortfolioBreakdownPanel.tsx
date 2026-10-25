/**
 * @module
 * Portfolio book and illustrative tax for the open demo session.
 *
 * Numbers come from `POST /api/portfolio`. This panel does not price a lot.
 */
"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui";
import { ValuationBadge } from "@/components/demo/ValuationBadge";
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { AllocationChart } from "@/components/demo/portfolio/AllocationChart";
import { TaxSummary, type TaxSummaryModel } from "@/components/demo/portfolio/TaxSummary";
import type {
  PortfolioHoldingModel,
  PortfolioResponseModel,
  SaleStrategyModel,
} from "@/components/demo/portfolio/model";
import { CountUpMoney, StaggerItem, StaggerList } from "@/components/motion";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import type { DemoPersonaId } from "@/lib/contracts";

const POLICY_LABEL = {
  never_sell: "Never sell",
  restricted: "Restricted",
  sellable: "Sellable",
} as const;

/**
 * Book, policy, and sale-tax summaries for the cookie session.
 *
 * @param props - Studio knobs. Jordan's amount and stress are sent so the sale
 *   summaries match the plan on screen. Alex omits those overrides.
 * @returns The panel, or a status line when the session cannot be read.
 * Side effects: one `POST /api/portfolio` when the inputs change.
 */
export function PortfolioBreakdownPanel({
  personaId,
  snapshotVersion,
  horizonDays,
  amountCents,
  repaymentMonths,
  keepFloors,
  marketDrop,
  onSaleTax,
}: {
  personaId: DemoPersonaId;
  snapshotVersion: number;
  horizonDays: 60 | 180;
  amountCents: number;
  repaymentMonths: number;
  keepFloors: boolean;
  marketDrop: boolean;
  /** Sale summaries keyed by plan id, for the strategy explanation. */
  onSaleTax?: (taxes: Readonly<Record<string, TaxSummaryModel>>) => void;
}) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [body, setBody] = useState<PortfolioResponseModel | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      await Promise.resolve();
      if (controller.signal.aborted) return;
      setStatus("loading");
      setMessage(null);
      try {
        const next = await loadPortfolio(
          {
            personaId,
            snapshotVersion,
            horizonDays,
            amountCents,
            repaymentMonths,
            keepFloors,
            marketDrop,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setBody(next);
        setStatus("ready");
        onSaleTax?.(saleTaxByPlan(next.saleStrategies));
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setStatus("error");
        setMessage(error instanceof Error ? error.message : "The portfolio could not be loaded.");
      }
    })();
    return () => controller.abort();
  }, [
    personaId,
    snapshotVersion,
    horizonDays,
    amountCents,
    repaymentMonths,
    keepFloors,
    marketDrop,
    onSaleTax,
  ]);

  const book = body?.breakdown;
  const sales = (body?.saleStrategies ?? []).filter((row) => row.tax !== null);

  return (
    <section
      className={`${panelClass} p-4 sm:p-5`}
      aria-labelledby="portfolio-heading"
      aria-busy={status === "loading"}
      data-testid="portfolio-breakdown"
    >
      <p className={eyebrowClass}>Portfolio</p>
      <h3 id="portfolio-heading" className="mt-1 text-base font-semibold text-ink">
        How the book is split
      </h3>
      <p className="mt-2 text-sm text-muted">
        Market value, basis, and unrealized gain come from the session. A live Alpaca observation is
        labeled. Every other mark is the scenario seed. Property equity is left out.
      </p>
      {status === "loading" ? (
        <p className="mt-3 text-sm text-muted" role="status">
          Reading the book.
        </p>
      ) : null}
      {status === "error" ? (
        <p className="mt-3 text-sm text-copper" role="alert">
          {message}
        </p>
      ) : null}
      {book ? (
        <>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className={eyebrowClass}>Investable book · {book.asOfDate}</p>
              <CountUpMoney
                amountCents={book.totalMarketValueCents}
                size="md"
                label="Investable book"
              />
            </div>
            <p className="text-sm text-muted">
              Concentration HHI {book.hhi === null ? "unavailable" : book.hhi.toFixed(6)}
            </p>
          </div>
          <p className="mt-2 text-sm text-muted">{book.disclaimer}</p>
          <div className="mt-4">
            <AllocationChart slices={book.classes} />
          </div>
          {book.propertyOmitted ? (
            <p className="mt-3 text-sm text-muted">
              Property is on the persona and is not part of this allocation.
            </p>
          ) : null}
          {book.salesAllowed ? null : (
            <p className="mt-3 text-sm text-muted">
              Sales are off for this persona, so brokerage lots stay restricted.
            </p>
          )}
          {book.nearLongTerm.length > 0 ? (
            <ul className="mt-3 space-y-1" data-testid="portfolio-near-long-term">
              {book.nearLongTerm.map((insight) => (
                <li key={insight.lotId} className="text-sm text-ink">
                  {insight.sentence}
                </li>
              ))}
            </ul>
          ) : null}
          <StaggerList className="mt-4 grid gap-3">
            {book.holdings.map((holding) => (
              <StaggerItem key={holding.id}>
                <HoldingCard holding={holding} />
              </StaggerItem>
            ))}
          </StaggerList>
          {sales.length > 0 ? (
            <div className="mt-6 space-y-5 border-t border-line pt-5">
              <div>
                <h4 className="text-sm font-semibold text-ink">Illustrative tax on each sale</h4>
                <p className="mt-1 text-sm text-muted">
                  {body?.optimizerFundsNetOfTax
                    ? "The funding plan sizes sales to after-tax cash."
                    : "The funding plan credits gross proceeds. Illustrative tax is inside the modeled cash cost, and after-tax net cash is lower. The modeled sale comparison sizes quantity to after-tax net."}
                </p>
              </div>
              {sales.map((row) =>
                row.tax ? (
                  <TaxSummary key={row.planId} summary={row.tax} heading={planTitle(row.planId)} />
                ) : null,
              )}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function HoldingCard({ holding }: { holding: PortfolioHoldingModel }) {
  const provenance =
    holding.valuationProvenance === "live_alpaca" ? "Live Alpaca" : holding.valuationMethod;
  return (
    <article className="rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className={eyebrowClass}>{holding.assetClass}</p>
          <h4 className="mt-1 text-sm font-semibold text-ink">{holding.symbol}</h4>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={holding.policy === "sellable" ? "positive" : "neutral"}>
            {POLICY_LABEL[holding.policy]}
          </Badge>
          <ValuationBadge method={provenance} date={holding.valuationDate} />
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">{holding.policyWhy}</p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Market value" cents={holding.marketValueCents} />
        <Stat label="Cost basis" cents={holding.costBasisCents} />
        <Stat label="Unrealized gain" cents={holding.unrealizedGainCents} />
        <div>
          <dt className={eyebrowClass}>Share of book</dt>
          <dd className="mt-1 font-mono text-sm tabular-nums text-ink">
            {(holding.concentrationBps / 100).toFixed(2)}%
          </dd>
        </div>
      </dl>
      {holding.lots.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-muted">
                <th className="py-2 pr-3 font-medium">Lot</th>
                <th className="py-2 pr-3 font-medium">Acquired</th>
                <th className="py-2 pr-3 font-medium">Period</th>
                <th className="py-2 pr-3 font-medium">Market</th>
                <th className="py-2 pr-3 font-medium">Basis</th>
                <th className="py-2 font-medium">Unrealized</th>
              </tr>
            </thead>
            <tbody>
              {holding.lots.map((lot) => (
                <tr key={lot.lotId} className="border-t border-line">
                  <td className="py-2 pr-3 font-mono text-xs">{lot.lotId}</td>
                  <td className="py-2 pr-3 font-mono tabular-nums">{lot.acquiredOn}</td>
                  <td className="py-2 pr-3">
                    {lot.holdingPeriod === "long_term" ? "Long-term" : "Short-term"}
                  </td>
                  <td className="py-2 pr-3">
                    <MoneyFigure amountCents={lot.marketValueCents} size="sm" label="Market" />
                  </td>
                  <td className="py-2 pr-3">
                    <MoneyFigure amountCents={lot.costBasisCents} size="sm" label="Basis" />
                  </td>
                  <td className="py-2">
                    <MoneyFigure amountCents={lot.unrealizedGainCents} size="sm" label="Gain" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>Short-term</span>
            <MoneyFigure
              amountCents={holding.shortTermMarketValueCents}
              size="sm"
              label="Short-term market value"
            />
            <span>Long-term</span>
            <MoneyFigure
              amountCents={holding.longTermMarketValueCents}
              size="sm"
              label="Long-term market value"
            />
          </p>
        </div>
      ) : null}
    </article>
  );
}

function Stat({ label, cents: amount }: { label: string; cents: number }) {
  return (
    <div>
      <dt className={eyebrowClass}>{label}</dt>
      <dd className="mt-1">
        <MoneyFigure amountCents={amount} size="sm" label={label} />
      </dd>
    </div>
  );
}

function saleTaxByPlan(strategies: readonly SaleStrategyModel[]): Record<string, TaxSummaryModel> {
  const taxes: Record<string, TaxSummaryModel> = {};
  for (const row of strategies) {
    if (row.tax) taxes[row.planId] = row.tax;
  }
  return taxes;
}

function planTitle(id: string): string {
  return id.replaceAll("_", " ").replaceAll("-", " ");
}

async function loadPortfolio(
  input: {
    personaId: DemoPersonaId;
    snapshotVersion: number;
    horizonDays: 60 | 180;
    amountCents: number;
    repaymentMonths: number;
    keepFloors: boolean;
    marketDrop: boolean;
  },
  signal: AbortSignal,
): Promise<PortfolioResponseModel> {
  const jordan = input.personaId === "jordan";
  const response = await fetch("/api/portfolio", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify({
      expectedSnapshotVersion: input.snapshotVersion,
      horizonDays: jordan ? input.horizonDays : 60,
      ...(jordan
        ? {
            purchaseAmountCents: input.amountCents,
            repaymentMonths: input.repaymentMonths,
            keepFloors: input.keepFloors,
            stressMarketDrop: input.marketDrop ? 0.25 : 0,
          }
        : {}),
    }),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    throw new Error(readError(payload) ?? "The portfolio was refused.");
  }
  if (!isPortfolio(payload)) {
    throw new Error("The portfolio response did not include a book.");
  }
  return payload;
}

function readError(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || !("error" in payload)) return null;
  const error = payload.error;
  if (!error || typeof error !== "object" || !("message" in error)) return null;
  return typeof error.message === "string" ? error.message : null;
}

function isPortfolio(payload: unknown): payload is PortfolioResponseModel {
  if (!payload || typeof payload !== "object") return false;
  const row = payload as Partial<PortfolioResponseModel>;
  return (
    typeof row.personaId === "string" &&
    typeof row.optimizerFundsNetOfTax === "boolean" &&
    row.breakdown !== undefined &&
    Array.isArray(row.breakdown.holdings) &&
    Array.isArray(row.breakdown.classes) &&
    Array.isArray(row.saleStrategies)
  );
}
