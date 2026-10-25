/**
 * @module
 * Client store for the Jeronimo golden demo.
 *
 * Stage, twist controls, and the latest analysis live here. Money comes from
 * the analysis route. A newer request aborts the previous fetch and drops a
 * body whose request id does not match.
 */
"use client";

import { useCallback, useRef, useState } from "react";
import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import {
  createRequestId,
  postJeronimoAnalysis,
  AnalyzeError,
} from "@/components/jeronimo/state/api";
import {
  applyAnalysisResult,
  diffRecommendations,
  nextStage,
  previousStage,
  resetTwist,
  stressTurnsOffNvdaProtection,
  type PlanChange,
  type RecommendationView,
  type StageId,
  type TwistInput,
} from "@/components/jeronimo/state/model";

/** Which evidence panel is open. Null keeps layer 2 closed. */
export type EvidenceLayer = "lab" | "tax" | "portfolio" | "alternatives" | null;

/** Fetch lifecycle. Pending is only true while a request is in flight. */
export type AnalysisPhase = "idle" | "pending" | "ready" | "error";

/** A selection handed up from a capital-flow or timeline slot. */
export interface SlotSelection {
  id: string;
  kind: "node" | "path" | "candidate" | "time";
}

/**
 * Jeronimo screen state and the handlers the shell calls.
 */
export interface JeronimoController {
  stage: StageId;
  presentation: boolean;
  twist: TwistInput;
  analysis: RecommendationView | null;
  /** Parsed analysis for visualization slots. Null before a readable analysis. */
  fundingAnalysis: FundingAnalysis | null;
  /** The payload replaced by `fundingAnalysis`. Null until a second result arrives. */
  previousFundingAnalysis: FundingAnalysis | null;
  change: PlanChange | null;
  phase: AnalysisPhase;
  error: string | null;
  layer: EvidenceLayer;
  developerOpen: boolean;
  selection: SlotSelection | null;
  goTo: (stage: StageId) => void;
  advance: () => void;
  retreat: () => void;
  analyze: () => void;
  updateTwist: (patch: Partial<TwistInput>, debounceMs: number) => void;
  reset: () => void;
  setPresentation: (on: boolean) => void;
  setLayer: (layer: EvidenceLayer) => void;
  setDeveloperOpen: (open: boolean) => void;
  onSelect: (selection: SlotSelection) => void;
}

/**
 * Holds the Jeronimo demo.
 *
 * @param initialPresentation - True when the page was opened with `?present=1`.
 * @returns Stage, analysis, and handlers. The first paint is the problem stage.
 * Side effects: `POST /api/jeronimo/analyze` when analysis or a twist runs.
 */
export function useJeronimoDemo(initialPresentation: boolean): JeronimoController {
  const [stage, setStage] = useState<StageId>("problem");
  const [presentation, setPresentation] = useState(initialPresentation);
  const [twist, setTwist] = useState<TwistInput>(() => resetTwist());
  const [analysis, setAnalysis] = useState<RecommendationView | null>(null);
  const [fundingAnalysis, setFundingAnalysis] = useState<FundingAnalysis | null>(null);
  const [previousFundingAnalysis, setPreviousFundingAnalysis] = useState<FundingAnalysis | null>(
    null,
  );
  const [change, setChange] = useState<PlanChange | null>(null);
  const [phase, setPhase] = useState<AnalysisPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [layer, setLayer] = useState<EvidenceLayer>(null);
  const [developerOpen, setDeveloperOpen] = useState(false);
  const [selection, setSelection] = useState<SlotSelection | null>(null);

  const latestId = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const twistRef = useRef(twist);
  const analysisRef = useRef(analysis);
  const fundingRef = useRef<FundingAnalysis | null>(null);
  const stageRef = useRef(stage);
  const phaseRef = useRef(phase);

  const run = useCallback(async (nextTwist: TwistInput) => {
    const requestId = createRequestId();
    latestId.current = requestId;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("pending");
    phaseRef.current = "pending";
    setError(null);
    try {
      const body = await postJeronimoAnalysis({ ...nextTwist, requestId }, controller.signal);
      const result = applyAnalysisResult({
        aborted: controller.signal.aborted,
        callRequestId: requestId,
        latestRequestId: latestId.current ?? requestId,
        body,
      });
      if (result.status === "dropped") return;
      setChange(diffRecommendations(analysisRef.current, result.view));
      setAnalysis(result.view);
      analysisRef.current = result.view;
      setPreviousFundingAnalysis(fundingRef.current);
      fundingRef.current = result.view.raw;
      setFundingAnalysis(result.view.raw);
      setPhase("ready");
      phaseRef.current = "ready";
      if (stageRef.current === "analyze") {
        stageRef.current = "reveal";
        setStage("reveal");
      }
    } catch (caught) {
      if (controller.signal.aborted || latestId.current !== requestId) return;
      setPhase("error");
      phaseRef.current = "error";
      setError(caught instanceof AnalyzeError ? caught.message : "The analysis did not complete.");
    }
  }, []);

  const goTo = useCallback(
    (next: StageId) => {
      stageRef.current = next;
      setStage(next);
      if (next === "analyze" && (phaseRef.current === "idle" || phaseRef.current === "error")) {
        void run(twistRef.current);
      }
      if (
        stressTurnsOffNvdaProtection(
          next,
          twistRef.current.protectNvda,
          fundingRef.current !== null,
        )
      ) {
        const unlocked = { ...twistRef.current, protectNvda: false };
        twistRef.current = unlocked;
        setTwist(unlocked);
        void run(unlocked);
      }
    },
    [run],
  );

  const analyze = useCallback(() => {
    stageRef.current = "analyze";
    setStage("analyze");
    void run(twistRef.current);
  }, [run]);

  const updateTwist = useCallback(
    (patch: Partial<TwistInput>, debounceMs: number) => {
      const next = { ...twistRef.current, ...patch };
      twistRef.current = next;
      setTwist(next);
      if (timer.current) clearTimeout(timer.current);
      if (debounceMs <= 0) {
        void run(next);
        return;
      }
      timer.current = setTimeout(() => {
        void run(twistRef.current);
      }, debounceMs);
    },
    [run],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    latestId.current = null;
    if (timer.current) clearTimeout(timer.current);
    const fresh = resetTwist();
    twistRef.current = fresh;
    analysisRef.current = null;
    fundingRef.current = null;
    stageRef.current = "problem";
    phaseRef.current = "idle";
    setStage("problem");
    setTwist(fresh);
    setAnalysis(null);
    setFundingAnalysis(null);
    setPreviousFundingAnalysis(null);
    setChange(null);
    setPhase("idle");
    setError(null);
    setLayer(null);
    setSelection(null);
    setDeveloperOpen(false);
  }, []);

  const advance = useCallback(() => {
    goTo(nextStage(stageRef.current));
  }, [goTo]);

  const retreat = useCallback(() => {
    goTo(previousStage(stageRef.current));
  }, [goTo]);

  return {
    stage,
    presentation,
    twist,
    analysis,
    fundingAnalysis,
    previousFundingAnalysis,
    change,
    phase,
    error,
    layer,
    developerOpen,
    selection,
    goTo,
    advance,
    retreat,
    analyze,
    updateTwist,
    reset,
    setPresentation,
    setLayer,
    setDeveloperOpen,
    onSelect: setSelection,
  };
}
