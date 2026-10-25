/**
 * @module
 * `POST /api/liquidation`.
 *
 * Models lot-level sale alternatives for the cookie session. It does not
 * submit an order, post a ledger entry, or change a saved plan. Sale prices
 * stay the session's fixture marks. When the Alpaca gate is open, daily bars
 * are read server-side and used only for historical volatility.
 */
import { z } from "zod";
import {
  assetPolicySchema,
  instrumentKeyForHolding,
  isoDate,
  type AssetPolicy,
  type Holding,
} from "@/lib/contracts";
import {
  DEFAULT_COST_ASSUMPTIONS,
  FinanceError,
  applyDailyCloseHistory,
  businessDaysBefore,
  getEffectiveAssetRestrictions,
  explainBlockedSales,
  explainLiquidationRanking,
  rankLiquidationCandidates,
  summarizeModeledSale,
  type LiquidationMarketObservation,
} from "@/lib/finance";
import { createAlpacaMarketAdapter } from "@/lib/providers";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";
import { assetPoliciesEnabled } from "@/lib/policies/feature";
import {
  dailyCloseHistory,
  describeMarketHistory,
  fixtureMarketHistory,
  type MarketHistoryView,
} from "@/app/api/liquidation/history";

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
    rejectScopedExtensionBearer(request);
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
        comparison: explainBlockedSales(
          snapshot.holdings.map((holding) => ({
            instrumentKey: instrumentKeyForHolding(holding),
            holdingId: holding.id,
            reasonCode: "SALES_NOT_ALLOWED",
          })),
        ),
        holdings: [],
        concentration: null,
        marketHistory: fixtureMarketHistory(
          "This persona's policy does not allow investment sales. No market read was made.",
        ),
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
    const marketHistory = await readMarketHistory(
      opened.scope.sessionId,
      snapshot.persona.asOfDate,
      snapshot.holdings,
    );
    const priced = applyDailyCloseHistory(observations, marketHistory.history);
    const policies = [
      ...(assetPoliciesEnabled() ? (snapshot.assetPolicies ?? []) : []),
      ...analysisPolicies(
        parsed.data.restrictions ?? [],
        snapshot.holdings,
        opened.scope.sessionId,
        snapshot.persona.asOfDate,
      ),
    ];
    const ranking = rankLiquidationCandidates({
      snapshotVersion: snapshot.snapshotVersion,
      holdings: snapshot.holdings,
      restrictions: getEffectiveAssetRestrictions({ holdings: snapshot.holdings }, policies),
      policies,
      marketObservations: priced,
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
      candidates: ranking.candidates.map((candidate) => ({
        ...candidate,
        taxSummary: summarizeModeledSale({
          holdings: snapshot.holdings,
          asOfDate: isoDate(snapshot.persona.asOfDate),
          legs: candidate.legs,
          objective: parsed.data.objective,
          notes: candidate.scoreExplanation,
          lossOffsetWithinBucket: false,
        }),
      })),
      excluded: ranking.excluded,
      warnings: ranking.warnings,
      holdings: ranking.holdings,
      concentration: ranking.concentration,
      marketHistory: marketHistory.view,
      comparison: explainLiquidationRanking(ranking),
    });
  } catch (error) {
    if (error instanceof FinanceError) {
      return jsonError(new RouteFailure("INVALID_INPUT", error.message), requestId);
    }
    return jsonError(error, requestId);
  }
}

/**
 * Reads daily bars when the Alpaca gate is open.
 * A thrown adapter error becomes a fixture view. The error text is dropped
 * so a URL or a key cannot reach the response.
 *
 * @param sessionId - Cache scope. Not written into the response.
 * @param asOfDate - Scenario date used to choose `start`.
 * @param holdings - Symbols to request. Bonds are left as fixtures by the adapter.
 * @returns Cent history for the ranker and the public provenance view.
 * Side effects: may GET the Alpaca data host. Does not call a trading route.
 */
async function readMarketHistory(
  sessionId: string,
  asOfDate: string,
  holdings: readonly Holding[],
): Promise<{ history: ReturnType<typeof dailyCloseHistory>; view: MarketHistoryView }> {
  try {
    const market = await createAlpacaMarketAdapter().readDailyBars({
      sessionId,
      asOfDate,
      instruments: holdings.map((holding) => ({
        instrumentKey: instrumentKeyForHolding(holding),
        symbol: holding.symbol,
        assetKind: holding.assetKind,
      })),
    });
    return { history: dailyCloseHistory(market), view: describeMarketHistory(market) };
  } catch {
    const view = fixtureMarketHistory(
      "Market history could not be read. Sale prices stay fixture marks.",
    );
    return { history: [], view };
  }
}

type AnalysisFilter = z.infer<typeof restrictionSchema>;

/**
 * Turns request-only filters into policies for this analysis.
 * The rows are not written. Saved policies are a separate list.
 *
 * @param filters - Checkbox and request filters. They are not a stored policy.
 * @param holdings - Session holdings the filter must name.
 * @param sessionId - Active session. Required by the policy schema and not persisted.
 * @param asOfDate - Scenario date used as the confirmation timestamp.
 * @returns One policy per filter.
 * @throws RouteFailure `INVALID_INPUT` when a filter matches nothing or is not a valid policy.
 * Side effects: none.
 */
function analysisPolicies(
  filters: readonly AnalysisFilter[],
  holdings: readonly Holding[],
  sessionId: string,
  asOfDate: string,
): AssetPolicy[] {
  const stamp = `${asOfDate}T00:00:00.000Z`;
  return filters.map((filter, index) => {
    const matched = holdings.filter((holding) => filterMatches(filter, holding));
    const holding = matched[0];
    if (!holding) {
      throw new RouteFailure(
        "INVALID_INPUT",
        "A sale filter does not match a holding in this session.",
      );
    }
    const instrumentKey = instrumentKeyForHolding(holding);
    const sameInstrument = matched.every(
      (row) =>
        row.assetKind === holding.assetKind && instrumentKeyForHolding(row) === instrumentKey,
    );
    if (!sameInstrument) {
      throw new RouteFailure("INVALID_INPUT", "A sale filter matches more than one instrument.");
    }
    const scope =
      filter.holdingId || (!filter.accountId && matched.length === 1)
        ? "holding"
        : filter.accountId
          ? "account"
          : "all_accounts";
    try {
      return assetPolicySchema.parse({
        id: `analysis-filter-${index}`,
        sessionId,
        scope,
        ...(scope === "holding" ? { holdingId: filter.holdingId ?? holding.id } : {}),
        ...(scope === "account" ? { accountId: filter.accountId } : {}),
        instrumentKey,
        instrumentKind: holding.assetKind,
        rule: filter.rule,
        ...(filter.rule === "min_units_held" ? { minUnitsHeld: filter.minUnitsHeld } : {}),
        collateralDisposition:
          filter.rule === "never_sell" ? "exclude" : "separate_approval_required",
        enabled: filter.enabled ?? true,
        createdBy: "user",
        confirmedAt: stamp,
        createdAt: stamp,
        updatedAt: stamp,
        version: 1,
      });
    } catch {
      throw new RouteFailure("INVALID_INPUT", "A sale filter is not a valid asset policy.");
    }
  });
}

/**
 * @param filter - One request filter.
 * @param holding - Session holding.
 * @returns True when every supplied field matches.
 * Side effects: none.
 */
function filterMatches(filter: AnalysisFilter, holding: Holding): boolean {
  if (filter.holdingId && filter.holdingId !== holding.id) return false;
  if (filter.accountId && filter.accountId !== holding.accountId) return false;
  if (filter.instrumentKey && filter.instrumentKey !== instrumentKeyForHolding(holding)) {
    return false;
  }
  if (filter.symbol && filter.symbol.trim().toUpperCase() !== holding.symbol.trim().toUpperCase()) {
    return false;
  }
  return Boolean(filter.holdingId || filter.accountId || filter.instrumentKey || filter.symbol);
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
