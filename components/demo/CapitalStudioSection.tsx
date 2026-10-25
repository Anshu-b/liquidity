/**
 * @module
 * Mount for Jordan's Capital Studio inside the demo shell.
 * The screen itself lives in `components/capital-studio`.
 */
"use client";

import { CapitalStudio } from "@/components/capital-studio/CapitalStudio";
import type { DemoAction } from "@/components/demo/state/types";
import type { CapitalModel } from "@/components/demo/view-model/types";
import type { DemoPersonaId } from "@/lib/contracts";

/**
 * Capital Studio for the demo section.
 *
 * @param props - The capital model supplies the parent stress flag. Dollars on the new screen come from the studio route.
 * @returns The full-viewport studio. It does not price a strategy itself.
 * Side effects: none beyond the studio's own fetch.
 */
export function CapitalStudioSection({
  capital,
  dispatch,
  scenario = null,
}: {
  capital: CapitalModel;
  scenario?: { personaId: DemoPersonaId; snapshotVersion: number } | null;
  dispatch: (action: DemoAction) => void;
  /** Kept so the demo frame can still pass the sale-panel context. The studio prices Jordan on its own route. */
  liquidation?: {
    personaId: DemoPersonaId;
    snapshotVersion: number;
    netCashNeedCents: number;
  };
}) {
  return (
    <CapitalStudio
      stressActive={capital.stress.active}
      onToggleStress={() => dispatch({ type: "toggle-market-drop" })}
      onShowAlex={() => dispatch({ type: "set-persona", personaId: "alex" })}
      guardrails={capital.guardrails ?? null}
      dispatch={dispatch}
      scenario={scenario}
    />
  );
}
