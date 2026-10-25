/**
 * @module
 * `POST /api/portfolio`.
 *
 * Builds the session book and illustrative tax for each funding candidate.
 * It does not store a plan, submit an order, or change `optimizeFunding`.
 * Sale marks stay the session's observations. Tax rates are the engine defaults.
 */
import { z } from "zod";
import { isoDate, type FundingPlan } from "@/lib/contracts";
import {
  FinanceError,
  buildPortfolioBreakdown,
  optimizeFunding,
  summarizeFundingPlanSales,
  type OptimizeInput,
} from "@/lib/finance";
import { normalizeSnapshot } from "@/lib/finance/snapshot";
import { applyScenarioEvents } from "@/app/api/_lib/applyEvents";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { requireSession } from "@/app/api/_lib/session";
import { assetPoliciesEnabled } from "@/lib/policies/feature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z
  .object({
    expectedSnapshotVersion: z.number().int().nonnegative(),
    horizonDays: z.union([z.literal(60), z.literal(180)]),
    purchaseAmountCents: z.number().int().nonnegative().optional(),
    repaymentMonths: z.number().int().positive().max(600).optional(),
    keepFloors: z.boolean().optional(),
    stressMarketDrop: z.union([z.literal(0), z.literal(0.25)]).optional(),
  })
  .strict();

/**
 * Returns the portfolio breakdown and sale-tax summaries for the cookie session.
 * The funding summaries use gross proceeds, matching `optimizeFunding`.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const payload: unknown = await request.json();
    const parsed = requestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The portfolio request could not be read.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const workspace = await gateway.getWorkspace(opened.session);
    const snapshot = workspace.snapshot;
    if (snapshot.snapshotVersion !== parsed.data.expectedSnapshotVersion) {
      throw new RouteFailure("STALE_VERSION", "Snapshot version is stale.");
    }
    const applied = applyScenarioEvents({
      asOfDate: snapshot.persona.asOfDate,
      inflows: snapshot.inflows,
      obligations: snapshot.obligations,
      events: workspace.scenarioEvents,
      stressHeader: parsed.data.stressMarketDrop ?? null,
    });
    const obligationIds = applied.obligations
      .filter((row) => row.status !== "paid")
      .map((row) => row.id);
    const keepFloors = parsed.data.keepFloors !== false;
    const optimizeInput: OptimizeInput = {
      asOfDate: snapshot.persona.asOfDate,
      horizonDays: parsed.data.horizonDays,
      accounts: snapshot.accounts,
      obligations: applied.obligations,
      inflows: applied.inflows,
      policy: snapshot.policies,
      transactions: snapshot.transactions,
      holdings: snapshot.holdings,
      assetPolicies: assetPoliciesEnabled() ? (snapshot.assetPolicies ?? []) : [],
      properties: snapshot.properties,
      hypotheticalFacilities: snapshot.hypotheticalFacilities,
      obligationIds,
      stressMarketDrop: applied.stressMarketDrop,
      createdAt: `${snapshot.persona.asOfDate}T00:00:00.000Z`,
      override: {
        ...(parsed.data.purchaseAmountCents !== undefined
          ? { purchaseAmountCents: parsed.data.purchaseAmountCents }
          : {}),
        ...(parsed.data.repaymentMonths !== undefined
          ? { repaymentMonths: parsed.data.repaymentMonths }
          : {}),
        ...(keepFloors ? {} : { checkingFloorCents: 0, savingsFloorCents: 0 }),
      },
    };
    const decision = optimizeFunding(optimizeInput);
    const normalized = normalizeSnapshot(optimizeInput);
    const asOf = isoDate(snapshot.persona.asOfDate);
    const breakdown = buildPortfolioBreakdown({
      asOfDate: asOf,
      accounts: snapshot.accounts,
      holdings: snapshot.holdings,
      policies: assetPoliciesEnabled() ? (snapshot.assetPolicies ?? []) : [],
      allowSales: snapshot.policies.allowSales,
      propertyCount: snapshot.properties.length,
    });
    const saleStrategies = decision.candidates.map((plan) => saleStrategy(normalized, plan));
    return jsonOk({
      simulated: true,
      requestId,
      personaId: snapshot.persona.id,
      displayName: snapshot.persona.displayName,
      snapshotVersion: snapshot.snapshotVersion,
      optimizerFundsNetOfTax: false,
      saleComparisonFundsNetOfTax: true,
      breakdown,
      saleStrategies,
    });
  } catch (error) {
    if (error instanceof FinanceError) {
      return jsonError(new RouteFailure("INVALID_INPUT", error.message), requestId);
    }
    return jsonError(error, requestId);
  }
}

function saleStrategy(snapshot: ReturnType<typeof normalizeSnapshot>, plan: FundingPlan) {
  return {
    planId: plan.id,
    estimatedCostCents: plan.estimatedCostCents,
    taxDragCents: plan.costBreakdown.capital_gains_tax ?? null,
    tax: summarizeFundingPlanSales(snapshot, plan),
  };
}
