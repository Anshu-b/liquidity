/**
 * @module
 * Client root for `/demo`.
 * The server page passes fixtures in. This component owns the reducer.
 */
"use client";

import { ActivitySection } from "@/components/demo/ActivitySection";
import { ApprovalDrawer } from "@/components/demo/ApprovalDrawer";
import { AskPanel } from "@/components/demo/AskPanel";
import { AutopilotSection } from "@/components/demo/AutopilotSection";
import { CapitalStudioSection } from "@/components/demo/CapitalStudioSection";
import { DemoShell } from "@/components/demo/DemoShell";
import { ShortcutHelp } from "@/components/demo/ShortcutHelp";
import { useDemoController, type DemoControllerInput } from "@/components/demo/useDemoController";

/**
 * Working demo.
 *
 * @param props - Parsed Alex and Jordan fixtures. Not a persona id from the query string.
 * @returns The shell and the active section.
 * Side effects: keyboard shortcuts and the replan timer, inside the controller.
 */
export function DemoApp(props: DemoControllerInput) {
  const { model, dispatch } = useDemoController(props);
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
