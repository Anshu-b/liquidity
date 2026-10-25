/**
 * @module
 * Connects Ask about this plan to the custom sandbox planner.
 *
 * The route registers this once. The planner validates and caps the situation
 * the same way `POST /api/custom/analyze` does, then the chat quotes that view.
 */
import { analyzeCustomSituation } from "@/lib/custom/analyze";
import { customSituationSchema } from "@/lib/custom/situation";
import { setCustomPlanSource, type CustomPlanDescription } from "@/lib/planChat/customBridge";
import { linesFromCustom } from "@/lib/planChat/dossier";

/**
 * Installs the sandbox planner for `screen: "custom"`.
 *
 * @returns Nothing.
 * Side effects: replaces the process-local custom plan source.
 */
export function registerCustomPlanChat(): void {
  setCustomPlanSource({
    describe(payload: unknown): CustomPlanDescription {
      const result = analyzeCustomSituation(payload);
      if (!result.ok) return { ok: false, error: result.error };
      const balances = balancesFrom(payload);
      if (!balances) return { ok: false, error: "Check the highlighted fields." };
      const view = result.view;
      return {
        ok: true,
        lines: linesFromCustom({
          personaName: view.personaName,
          asOfLabel: view.asOfLabel,
          headline: view.headline,
          recommendation: view.recommendation,
          purchaseCents: view.purchaseCents,
          targetLabel: view.targetLabel,
          targetCents: view.targetCents,
          dueLines: view.dueLines,
          netWorthCents: view.netWorthCents,
          shortfallCents: view.shortfallCents,
          addedCosts: view.addedCosts,
          totalCents: view.totalCents,
          alternatives: view.alternatives,
          stressActive: view.stressActive,
          stressNote: view.stressNote,
          calculation: view.calculation
            ? {
                term: view.calculation.term,
                methodNote: view.calculation.methodNote,
                formulas: view.calculation.draws.map((draw) => `${draw.label}: ${draw.formula}`),
                repayment: view.calculation.repayment,
                windowNote: view.calculation.windowNote,
              }
            : null,
          mixLabel: view.mixLabel,
          disclaimer: view.disclaimer,
          feasible: view.feasible,
          flows: view.flows.map((flow) => ({
            label: flow.label,
            amountCents: flow.amountCents,
            date: flow.date,
            note: flow.note,
          })),
          checkingCents: balances.checkingCents,
          savingsCents: balances.savingsCents,
        }),
      };
    },
  });
}

function balancesFrom(payload: unknown): { checkingCents: number; savingsCents: number } | null {
  if (!payload || typeof payload !== "object") return null;
  const parsed = customSituationSchema.safeParse((payload as { situation?: unknown }).situation);
  if (!parsed.success) return null;
  return {
    checkingCents: parsed.data.checkingCents,
    savingsCents: parsed.data.savingsCents,
  };
}
