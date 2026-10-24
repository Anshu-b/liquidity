/**
 * @module
 * `POST /api/liquidation`.
 *
 * Models lot-level sale alternatives for the cookie session. It does not
 * submit an order, post a ledger entry, or change a saved plan. Prices are
 * the session's fixture marks. A fixture is never labeled live.
 */
import { z } from "zod";
import { isoDate } from "@/lib/contracts";
import {
  DEFAULT_COST_ASSUMPTIONS,
  FinanceError,
  businessDaysBefore,
  instrumentKeyForHolding,
  rankLiquidationCandidates,
  type LiquidationMarketObservation,
  type LiquidationRestriction,
} from "@/lib/finance";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const restrictionSchema = z
  .object({
    instrumentKey: z.string().min(1).max(80).optional(),
    symbol: z.string().min(1).max(32).optional(),
    holdingId: z.string().min(1).max(81).optional(),
    accountId: z.string().min(1).max(81).optional(),
    rule: z.enum(["never_sell", "avoid_selling", "approval_required", "min_units_held"]),
    minUnitsHeld: z
      .string()
      .regex(/^(0|[1-9]\d*)(\.\d+)?$/)
      .optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

const requestSchema = z
  .object({
    netCashNeedCents: z.number().int().positive(),
    /** Obligation due date, `YYYY-MM-DD`. The handler applies the persona payment buffer. */
    cashNeededOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    objective: z.enum(["lowest_modeled_cost", "preserve_diversification", "balanced"]),
    expectedSnapshotVersion: z.number().int().nonnegative(),
    restrictions: z.array(restrictionSchema).max(40).optional(),
  })
  .strict();

/** Illustrative federal rates already used by the funding engine. State tax is not supplied. */
const ROUTE_TAX = {
  federalLongTermRate: DEFAULT_COST_ASSUMPTIONS.longTermCapitalGainsRate,
  federalShortTermRate: DEFAULT_COST_ASSUMPTIONS.shortTermCapitalGainsRate,
  stateRate: 0,
  lossOffsetAssumed: false,
} as const;

/**
 * Returns modeled sale bundles for one objective.
 * Settlement must land on or before the obligation date minus the persona's
 * payment buffer, counted in business days. Loss offset is off.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const payload: unknown = await request.json();
    const parsed = requestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure(
        "INVALID_INPUT",
        "The request body does not match the liquidation contract.",
      );
    }
    let due;
    try {
      due = isoDate(parsed.data.cashNeededOn);
    } catch {
      throw new RouteFailure("INVALID_INPUT", "cashNeededOn must be a real YYYY-MM-DD date.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const workspace = await gateway.getWorkspace(opened.session);
    const snapshot = workspace.snapshot;
    if (snapshot.snapshotVersion !== parsed.data.expectedSnapshotVersion) {
      throw new RouteFailure("STALE_VERSION", "Snapshot version is stale.");
    }
    const buffer = snapshot.policies.paymentBufferDays;
    const fundingDeadline = buffer > 0 ? businessDaysBefore(due, buffer) : due;
    const restrictions: LiquidationRestriction[] = parsed.data.restrictions ?? [];
    const assumptions = {
      ...ROUTE_TAX,
      equitySettlementBusinessDays: DEFAULT_COST_ASSUMPTIONS.equitySettlementBusinessDays,
      cryptoAccessDays: 1,
      fixedFeeCents: 0,
      spreadBps: 0,
      paymentBufferDays: buffer,
      priceProvenance: "fixture" as const,
    };
    if (!snapshot.policies.allowSales) {
      return jsonOk({
        simulated: true,
        priceProvenance: "fixture",
        marketDataStatus: "scenario_only",
        snapshotVersion: snapshot.snapshotVersion,
        requestId,
        obligationDueOn: due,
        fundingDeadline,
        assumptions,
        candidates: [],
        excluded: snapshot.holdings.map((holding) => ({
          instrumentKey: instrumentKeyForHolding(holding),
          holdingId: holding.id,
          reasonCode: "SALES_NOT_ALLOWED",
        })),
        warnings: [
          "sales_not_allowed: This persona's policy does not allow investment sales. No sale was modeled.",
        ],
        holdings: [],
        concentration: null,
      });
    }
    const observations: LiquidationMarketObservation[] = snapshot.holdings.map((holding) => ({
      instrumentKey: instrumentKeyForHolding(holding),
      assetKind: holding.assetKind,
      source: "scenario",
      provenance: "fixture",
      observedAt: holding.observation.observedAt,
      retrievedAt: holding.observation.observedAt,
      currency: "USD",
      priceCents: holding.unitPriceCents,
      status: holding.unitPriceCents > 0 ? "scenario" : "unavailable",
    }));
    const ranking = rankLiquidationCandidates({
      snapshotVersion: snapshot.snapshotVersion,
      holdings: snapshot.holdings,
      restrictions,
      marketObservations: observations,
      netCashNeedCents: parsed.data.netCashNeedCents,
      cashNeededOn: fundingDeadline,
      asOfDate: snapshot.persona.asOfDate,
      taxAssumptions: ROUTE_TAX,
      executionAssumptions: {
        equitySettlementBusinessDays: assumptions.equitySettlementBusinessDays,
        cryptoAccessDays: assumptions.cryptoAccessDays,
        fixedFeeCents: 0,
      },
      objective: parsed.data.objective,
      collateralLines: collateralLines(snapshot.accounts, snapshot.holdings),
    });
    return jsonOk({
      simulated: true,
      priceProvenance: "fixture",
      marketDataStatus: ranking.marketEvidenceStatus,
      snapshotVersion: snapshot.snapshotVersion,
      requestId,
      obligationDueOn: due,
      fundingDeadline,
      assumptions,
      candidates: ranking.candidates,
      excluded: ranking.excluded,
      warnings: ranking.warnings,
      holdings: ranking.holdings,
      concentration: ranking.concentration,
    });
  } catch (error) {
    if (error instanceof FinanceError) {
      return jsonError(new RouteFailure("INVALID_INPUT", error.message), requestId);
    }
    return jsonError(error, requestId);
  }
}

/**
 * Lines whose outstanding balance or pledged collateral can reject a sale.
 * A zero-balance line with no pledged holding is omitted so an unused facility
 * does not look like a constraint. Crypto is not eligible collateral.
 *
 * @param accounts - Session accounts.
 * @param holdings - Session holdings.
 * @returns Lines passed into the pure ranker.
 * Side effects: none.
 */
function collateralLines(
  accounts: readonly {
    id: string;
    kind: string;
    outstandingBalanceCents?: number;
    creditTerms?: { maxLtv?: number; collateralAccountIds?: readonly string[] };
  }[],
  holdings: readonly {
    id: string;
    accountId: string;
    assetKind: string;
    collateralPledged: boolean;
  }[],
) {
  const lines = [];
  for (const account of accounts) {
    if (account.kind !== "line_of_credit") continue;
    const collateralAccountIds = account.creditTerms?.collateralAccountIds ?? [];
    const maxLtv = account.creditTerms?.maxLtv;
    if (maxLtv === undefined || collateralAccountIds.length === 0) continue;
    const covered = holdings.filter(
      (holding) =>
        collateralAccountIds.includes(holding.accountId) && holding.assetKind !== "crypto",
    );
    const outstanding = account.outstandingBalanceCents ?? 0;
    const pledged = covered.some((holding) => holding.collateralPledged);
    if (outstanding <= 0 && !pledged) continue;
    lines.push({
      id: account.id,
      collateralHoldingIds: covered.map((holding) => holding.id),
      outstandingBalanceCents: outstanding,
      maxLtv,
      marketDrop: 0,
    });
  }
  return lines;
}
