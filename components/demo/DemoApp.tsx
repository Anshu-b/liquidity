/**
 * @module
 * Client root for `/demo`.
 * The live controller talks to the finance engine. The fixture controller
 * remains when that session cannot be opened.
 */
"use client";

import { ActivitySection } from "@/components/demo/ActivitySection";
import { ApprovalDrawer } from "@/components/demo/ApprovalDrawer";
import { AskPanel } from "@/components/demo/AskPanel";
import { AutopilotSection } from "@/components/demo/AutopilotSection";
import { CapitalStudioSection } from "@/components/demo/CapitalStudioSection";
import { DemoShell } from "@/components/demo/DemoShell";
import { PresenterRail } from "@/components/demo/presenter/PresenterRail";
import { ShortcutHelp } from "@/components/demo/ShortcutHelp";
import { useEffect, useRef } from "react";
import { useLiveDemo } from "@/components/demo/state/useLiveDemo";
import type { DemoPersonaId } from "@/lib/contracts";
import { useDemoController, type DemoControllerInput } from "@/components/demo/useDemoController";
import type { DemoAction } from "@/components/demo/state/types";
import type { DemoScreenModel } from "@/components/demo/view-model/types";

/**
 * Working demo.
 *
 * @param props - Parsed Alex and Jordan fixtures, used only if the live session fails.
 * @returns The shell and the active section.
 * Side effects: a session and a plan request, or the fixture reducer.
 */
export function DemoApp({
  presenter = false,
  initialPersona = "alex",
  ...props
}: DemoControllerInput & { presenter?: boolean; initialPersona?: DemoPersonaId }) {
  const live = useLiveDemo({ initialPresenter: presenter, initialPersona });
  if (live.status === "live" && live.model) {
    return (
      <>
        <DemoFrame model={live.model} dispatch={live.dispatch} live />
        {live.presenter ? (
          <PresenterRail
            step={live.step}
            onNext={live.advance}
            onBack={live.retreat}
            onClose={live.closePresenter}
          />
        ) : null}
      </>
    );
  }
  if (live.status === "fixture") return <FixtureDemo initialPersona={initialPersona} {...props} />;
  return (
    <div className="px-6 py-16" role="status" data-testid="demo-opening">
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">Liquidity</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">
        Opening the finance engine
      </h1>
      <p className="mt-3 max-w-xl text-sm text-muted">
        Starting Alex&apos;s session and computing the conditional plan. Totals appear when
        optimizeFunding returns.
      </p>
    </div>
  );
}

function FixtureDemo({
  initialPersona = "alex",
  ...props
}: DemoControllerInput & { initialPersona?: DemoPersonaId }) {
  const { model, dispatch } = useDemoController(props);
  const applied = useRef(false);
  useEffect(() => {
    if (applied.current) return;
    applied.current = true;
    if (initialPersona === "jordan") dispatch({ type: "set-persona", personaId: "jordan" });
  }, [dispatch, initialPersona]);
  return (
    <>
      <p
        className="border-b border-copper/40 bg-copper/10 px-4 py-2 text-sm text-ink"
        role="status"
        data-testid="fixture-fallback"
      >
        Offline fixture. The finance engine session did not open. Dollar totals on this screen are
        the committed oracle, not a live recompute.
      </p>
      <DemoFrame model={model} dispatch={dispatch} />
    </>
  );
}

function DemoFrame({
  model,
  dispatch,
  live = false,
}: {
  model: DemoScreenModel;
  dispatch: (action: DemoAction) => void;
  /** True when the finance-engine session is open. The fixture path stays false. */
  live?: boolean;
}) {
  const scenario = live
    ? { personaId: model.personaId, snapshotVersion: model.snapshotVersion }
    : null;
  return (
    <>
      <DemoShell model={model} dispatch={dispatch}>
        {model.section === "autopilot" ? (
          <AutopilotSection
            autopilot={model.autopilot}
            emergencyNote={model.emergencyNote}
            dispatch={dispatch}
            scenario={scenario}
          />
        ) : null}
        {model.section === "capital" ? (
          <CapitalStudioSection
            capital={model.capital}
            dispatch={dispatch}
            scenario={scenario}
            liquidation={{
              personaId: model.personaId,
              snapshotVersion: model.snapshotVersion,
              netCashNeedCents: model.capital.amountCents,
            }}
          />
        ) : null}
        {model.section === "activity" ? (
          <ActivitySection
            activity={model.activity}
            dispatch={dispatch}
            activityFeed={model.activityFeed === true}
          />
        ) : null}
        {model.section === "ask" ? <AskPanel ask={model.ask} dispatch={dispatch} /> : null}
      </DemoShell>
      <ApprovalDrawer approval={model.approval} dispatch={dispatch} />
      <ShortcutHelp open={model.helpOpen} dispatch={dispatch} />
    </>
  );
}
