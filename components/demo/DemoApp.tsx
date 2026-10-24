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
import { ShortcutHelp } from "@/components/demo/ShortcutHelp";
import { useLiveDemo } from "@/components/demo/state/useLiveDemo";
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
export function DemoApp(props: DemoControllerInput) {
  const live = useLiveDemo();
  if (live.status === "live" && live.model)
    return <DemoFrame model={live.model} dispatch={live.dispatch} />;
  if (live.status === "fixture") return <FixtureDemo {...props} />;
  return (
    <p className="px-6 py-10 text-sm text-muted" role="status">
      Opening the finance engine…
    </p>
  );
}

function FixtureDemo(props: DemoControllerInput) {
  const { model, dispatch } = useDemoController(props);
  return <DemoFrame model={model} dispatch={dispatch} />;
}

function DemoFrame({
  model,
  dispatch,
}: {
  model: DemoScreenModel;
  dispatch: (action: DemoAction) => void;
}) {
  return (
    <>
      <DemoShell model={model} dispatch={dispatch}>
        {model.section === "autopilot" ? (
          <AutopilotSection
            autopilot={model.autopilot}
            emergencyNote={model.emergencyNote}
            dispatch={dispatch}
          />
        ) : null}
        {model.section === "capital" ? (
          <CapitalStudioSection capital={model.capital} dispatch={dispatch} />
        ) : null}
        {model.section === "activity" ? (
          <ActivitySection activity={model.activity} dispatch={dispatch} />
        ) : null}
        {model.section === "ask" ? <AskPanel ask={model.ask} dispatch={dispatch} /> : null}
      </DemoShell>
      <ApprovalDrawer approval={model.approval} dispatch={dispatch} />
      <ShortcutHelp open={model.helpOpen} dispatch={dispatch} />
    </>
  );
}
