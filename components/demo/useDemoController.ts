/**
 * @module
 * Wires the reducer, the fixture screen model, and presenter keyboard shortcuts.
 */
"use client";

import { useEffect, useMemo, useReducer } from "react";
import type { AlexOracle, JordanOracle, PersonaSeed } from "@/lib/demo";
import { demoReducer, createInitialDemoState } from "@/components/demo/state/reducer";
import type { DemoAction, DemoSection } from "@/components/demo/state/types";
import { buildDemoScreenModel } from "@/components/demo/view-model/fromFixtures";

/** Seeds the server page passes in. The controller does not import the JSON itself. */
export interface DemoControllerInput {
  alexSeed: PersonaSeed;
  alexOracle: AlexOracle;
  jordanSeed: PersonaSeed;
  jordanOracle: JordanOracle;
}

const SECTIONS: Record<string, DemoSection> = {
  "1": "autopilot",
  "2": "capital",
  "3": "activity",
  "4": "ask",
};

/**
 * Demo state for the client shell.
 *
 * @param input - Parsed Alex and Jordan fixtures.
 * @returns The screen model and a dispatcher.
 * Side effects: a window key listener and a short timer for the replan pulse.
 */
export function useDemoController(input: DemoControllerInput) {
  const [state, dispatch] = useReducer(demoReducer, input, (seed) =>
    createInitialDemoState({
      jordanNeedCents: seed.jordanOracle.needCents,
      jordanHorizonDays: seed.jordanOracle.horizonDays,
      jordanRepaymentMonths: seed.jordanOracle.repaymentMonths,
    }),
  );
  useEffect(() => {
    if (!state.alex.replanPulse) {
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => dispatch({ type: "finish-replan-pulse" }),
      reduced ? 0 : 700,
    );
    return () => window.clearTimeout(timer);
  }, [state.alex.replanPulse]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const key = event.key.toLowerCase();
      const command = commandForKey(key, state.alex.approvalOpen);
      if (!command) {
        return;
      }
      event.preventDefault();
      dispatch(command);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.alex.approvalOpen]);

  const model = useMemo(() => buildDemoScreenModel({ state, ...input }), [state, input]);
  return { model, dispatch };
}

function commandForKey(key: string, approvalOpen: boolean): DemoAction | null {
  const section = SECTIONS[key];
  if (section) {
    return { type: "set-section", section };
  }
  switch (key) {
    case "a":
      return { type: "set-persona", personaId: "alex" };
    case "b":
      return { type: "set-persona", personaId: "jordan" };
    case "d":
      return { type: "delay-payroll" };
    case "e":
      return { type: "unexpected-expense" };
    case "t":
      return { type: "reject-transfer" };
    case "r":
      return { type: "reset" };
    case "p":
      return approvalOpen ? { type: "close-approval" } : { type: "open-approval" };
    case "?":
      return { type: "toggle-help" };
    case "escape":
      return { type: "close-overlays" };
    default:
      return null;
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}
