/**
 * @module
 * Turns lab controls into proposed changes.
 * Dollar inputs are already cents. A control left at rest is omitted.
 */
import { annualRate, isoDate, type ProposedChange } from "@/lib/contracts";

/** Draft controls. `null` means the person has not moved that control. */
export interface LabDraft {
  horizon: 7 | 30 | 60;
  account: "checking" | "savings";
  /** Calendar days. `0` is omitted. */
  payrollDays: number;
  /** Cents. `null` until the floor slider moves. */
  checkingFloorCents: number | null;
  /** Cents. `0` is omitted. */
  expenseCents: number;
  /** Scenario date. Ignored unless the expense is positive. */
  expenseDate: string;
  /** Decimal haircut. `0` is omitted so a recorded 25% stress stays on the baseline. */
  stress: 0 | 0.1 | 0.2 | 0.3;
  /** Decimal annual rate. `null` until the person opts in. */
  apr: number | null;
}

/**
 * Builds the change list for one persona.
 *
 * @param draft - Current controls. Amounts are integer cents.
 * @param personaId - Alex sends a payroll delay. Jordan sends stress and an optional APR.
 * @returns Changes in a stable order. Empty when every control is at rest.
 * Side effects: none.
 */
export function buildScenarioChanges(
  draft: LabDraft,
  personaId: "alex" | "jordan",
): ProposedChange[] {
  const changes: ProposedChange[] = [];
  if (personaId === "alex" && draft.payrollDays > 0) {
    changes.push({ type: "payroll_delay", days: Math.round(draft.payrollDays) });
  }
  if (draft.checkingFloorCents !== null) {
    changes.push({ type: "checking_floor", checkingFloorCents: draft.checkingFloorCents });
  }
  if (draft.expenseCents > 0 && /^\d{4}-\d{2}-\d{2}$/.test(draft.expenseDate)) {
    changes.push({
      type: "expense",
      amountCents: draft.expenseCents,
      dueOn: isoDate(draft.expenseDate),
      title: "Proposed expense",
    });
  }
  if (personaId === "jordan" && draft.stress > 0) {
    changes.push({ type: "market_stress", dropRatio: draft.stress });
  }
  if (
    personaId === "jordan" &&
    draft.apr !== null &&
    Number.isFinite(draft.apr) &&
    draft.apr >= 0 &&
    draft.apr <= 1
  ) {
    changes.push({ type: "borrowing_apr", annualRate: annualRate(draft.apr) });
  }
  return changes;
}

/**
 * Resting controls for a persona. Nothing is sent until the person edits.
 *
 * @param personaId - `alex` or `jordan`.
 * @returns A draft with a 30-day chart and no changes.
 * Side effects: none.
 */
export function initialLabDraft(_personaId: "alex" | "jordan"): LabDraft {
  return {
    horizon: 30,
    account: "checking",
    payrollDays: 0,
    checkingFloorCents: null,
    expenseCents: 0,
    expenseDate: "",
    stress: 0,
    apr: null,
  };
}
