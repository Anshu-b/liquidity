/**
 * @module
 * Read-only Jeronimo analysis.
 *
 * The fixture stays on the server. Callers send overrides, not a persona.
 * Nothing is stored and no provider is called.
 */
import { z } from "zod";
import { isoDateSchema } from "@/lib/contracts";
import { jeronimoNvdaPolicy, jeronimoPersona, jeronimoPurchase } from "@/lib/demo/jeronimo/fixture";
import { FinanceError } from "@/lib/finance/errors";
import { analyzeFunding, type FundingAnalysisReport } from "@/lib/finance/fundingAnalysis";
import type { ScenarioSnapshot } from "@/lib/finance/scenarioImpact";
import { RouteFailure } from "@/app/api/_lib/http";

const analyzeRequestSchema = z
  .object({
    purchaseCents: z.number().int().positive().max(25_000_000).optional(),
    paycheckDate: isoDateSchema.optional(),
    paycheckCents: z.number().int().nonnegative().max(100_000_000).optional(),
    checkingFloorCents: z.number().int().nonnegative().max(100_000_000).optional(),
    protectedSymbols: z
      .array(
        z
          .string()
          .trim()
          .regex(/^[A-Za-z][A-Za-z0-9./-]{0,15}$/),
      )
      .max(20)
      .optional(),
    marketShockPct: z.number().finite().gte(-90).lte(100).optional(),
    checkout: z.enum(["card", "debit"]).optional(),
  })
  .strict();

/**
 * Runs the Jeronimo fixture through `analyzeFunding`.
 *
 * @param payload - Override object. `{}` is the fixture defaults. Amounts are cents.
 *   `marketShockPct` is a percent. An empty `protectedSymbols` list drops `never_sell`.
 * @param requestId - HTTP request id. It is not an input to the engine.
 * @returns `requestId`, the server headline, the lifecycle, and the analysis.
 * @throws RouteFailure `INVALID_INPUT` when the body or the draft is outside the contract.
 * Side effects: none.
 */
export function runJeronimoAnalysis(
  payload: unknown,
  requestId: string,
): FundingAnalysisReport & {
  requestId: string;
} {
  const parsed = analyzeRequestSchema.safeParse(payload);
  if (!parsed.success) {
    throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
  }
  const { checkout, ...overrides } = parsed.data;
  try {
    const report = analyzeFunding(
      jeronimoSnapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      overrides,
      checkout ?? "card",
      "jeronimo-card",
    );
    return { requestId, ...report };
  } catch (error) {
    if (error instanceof FinanceError && error.code === "invalid_scenario") {
      throw new RouteFailure("INVALID_INPUT", error.message);
    }
    throw error;
  }
}

const shellRequestIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/);

const shellRequestSchema = z
  .object({
    purchaseAmountCents: z.number().int().positive().max(25_000_000).optional(),
    paycheckDate: isoDateSchema.optional(),
    protectNvda: z.boolean().optional(),
    marketShock: z.number().finite().gte(0).lte(0.9).optional(),
    reserveFloorCents: z.number().int().nonnegative().max(100_000_000).optional(),
    checkout: z.enum(["card", "debit"]).optional(),
    requestId: shellRequestIdSchema.optional(),
  })
  .strict();

/**
 * Maps the Jeronimo shell twist onto `analyzeFunding`.
 *
 * @param payload - Shell body. Amounts are cents. `marketShock` is a decimal decline (`0.2` is 20%).
 * @param fallbackRequestId - Used when the body omits `requestId`.
 * @returns The analysis report. The caller's `requestId` is echoed when it is present.
 * @throws RouteFailure `INVALID_INPUT` when the body is outside the shell contract.
 * Side effects: none.
 */
export function runJeronimoShellAnalysis(
  payload: unknown,
  fallbackRequestId: string,
): FundingAnalysisReport & { requestId: string } {
  const parsed = shellRequestSchema.safeParse(payload);
  if (!parsed.success) {
    throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
  }
  const data = parsed.data;
  const shock =
    data.marketShock === undefined || data.marketShock === 0
      ? undefined
      : -Math.round(data.marketShock * 100);
  return runJeronimoAnalysis(
    {
      ...(data.purchaseAmountCents === undefined
        ? {}
        : { purchaseCents: data.purchaseAmountCents }),
      ...(data.paycheckDate === undefined ? {} : { paycheckDate: data.paycheckDate }),
      ...(data.reserveFloorCents === undefined
        ? {}
        : { checkingFloorCents: data.reserveFloorCents }),
      ...(data.protectNvda === false ? { protectedSymbols: [] } : {}),
      ...(shock === undefined ? {} : { marketShockPct: shock }),
      ...(data.checkout === undefined ? {} : { checkout: data.checkout }),
    },
    data.requestId ?? fallbackRequestId,
  );
}

function jeronimoSnapshot(): ScenarioSnapshot {
  return {
    snapshotVersion: 1,
    asOfDate: jeronimoPersona.asOfDate,
    horizonDays: 60,
    previewHorizonDays: 60,
    accounts: jeronimoPersona.accounts,
    obligations: jeronimoPersona.obligations,
    inflows: jeronimoPersona.inflows,
    transactions: jeronimoPersona.transactions,
    holdings: jeronimoPersona.holdings,
    assetPolicies: [jeronimoNvdaPolicy],
    properties: jeronimoPersona.properties,
    hypotheticalFacilities: jeronimoPersona.hypotheticalFacilities,
  };
}
