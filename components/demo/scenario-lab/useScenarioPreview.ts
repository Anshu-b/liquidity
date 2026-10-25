/**
 * @module
 * Debounced read-only preview for the scenario lab.
 * A slower response cannot replace a newer nonce or a newer snapshot version.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { previewScenario } from "@/lib/api/client";
import type { DemoPersonaId, ScenarioPreviewResponse } from "@/lib/contracts";
import { shouldApplyPreviewResponse } from "@/components/demo/scenario-lab/nonce";
import {
  buildScenarioChanges,
  initialLabDraft,
  type LabDraft,
} from "@/components/demo/scenario-lab/changes";

/** What the lab is showing. */
export interface ScenarioPreviewState {
  draft: LabDraft;
  setDraft: (next: LabDraft | ((current: LabDraft) => LabDraft)) => void;
  preview: ScenarioPreviewResponse | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** Sends the current draft without waiting for the debounce. */
  analyze: () => void;
  /** Returns every control to rest and requests the untouched snapshot. */
  reset: () => void;
}

/**
 * Loads a preview for the live session.
 *
 * @param input.enabled - False on the fixture fallback, which must not call the route.
 * @param input.personaId - Chooses which controls become changes.
 * @param input.snapshotVersion - Counter on screen. A mismatch drops the response.
 * @returns Draft controls, the last accepted preview, and analyze/reset.
 * Side effects: `POST /api/scenario-preview`. Does not store a plan.
 */
export function useScenarioPreview(input: {
  enabled: boolean;
  personaId: DemoPersonaId;
  snapshotVersion: number;
}): ScenarioPreviewState {
  const [draft, setDraft] = useState<LabDraft>(() => initialLabDraft(input.personaId));
  const [preview, setPreview] = useState<ScenarioPreviewResponse | null>(null);
  const [status, setStatus] = useState<ScenarioPreviewState["status"]>("idle");
  const [error, setError] = useState<string | null>(null);
  const [flush, setFlush] = useState(0);
  const nonce = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const personaRef = useRef(input.personaId);
  const immediate = useRef(true);

  useEffect(() => {
    if (personaRef.current === input.personaId) return;
    personaRef.current = input.personaId;
    immediate.current = true;
    setDraft(initialLabDraft(input.personaId));
    setPreview(null);
  }, [input.personaId]);

  useEffect(() => {
    if (!input.enabled) return;
    const delay = immediate.current ? 0 : 280;
    immediate.current = false;
    const handle = window.setTimeout(() => {
      const current = String(++nonce.current);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setStatus("loading");
      previewScenario(
        {
          expectedSnapshotVersion: input.snapshotVersion,
          clientNonce: current,
          previewHorizonDays: draft.horizon,
          engineHorizonDays: 60,
          clampProfile: input.personaId === "alex" ? "alex_lab" : "jordan_lab",
          changes: buildScenarioChanges(draft, input.personaId),
        },
        controller.signal,
      )
        .then((body) => {
          if (
            !shouldApplyPreviewResponse(
              String(nonce.current),
              body.clientNonce,
              body.snapshotVersion,
              input.snapshotVersion,
            )
          ) {
            return;
          }
          setPreview(body);
          setError(null);
          setStatus("ready");
        })
        .catch((caught: unknown) => {
          if (caught instanceof Error && caught.name === "AbortError") return;
          if (current !== String(nonce.current)) return;
          setStatus("error");
          setError(caught instanceof Error ? caught.message : "The preview failed.");
        });
    }, delay);
    return () => window.clearTimeout(handle);
  }, [draft, flush, input.enabled, input.personaId, input.snapshotVersion]);

  return {
    draft,
    setDraft,
    preview,
    status,
    error,
    analyze: () => {
      immediate.current = true;
      setFlush((value) => value + 1);
    },
    reset: () => {
      immediate.current = true;
      setDraft(initialLabDraft(input.personaId));
    },
  };
}
