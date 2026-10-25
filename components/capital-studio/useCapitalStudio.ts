/**
 * @module
 * Loads the Capital Studio view and drops stale responses.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { acceptStudioResponse } from "@/lib/demo/capitalStudio/accept";
import type { StudioView } from "@/lib/demo/capitalStudio/types";

/** What the screen is asking the route to price. */
export interface StudioQuery {
  /** `0` uses scenario marks. `-25` reruns with the sale-price haircut. */
  marketShockPct: 0 | -25;
  /** Holding symbols locked out of sales. Empty is the default book. */
  protectedSymbols?: readonly string[];
  /** When true, the engine ranks again with the securities line excluded. */
  excludeBorrowing?: boolean;
}

/**
 * Fetches one studio view for the current query.
 *
 * @param query - Shock and locks. A new object with the same values does not matter; the hook keys on the contents.
 * @returns The latest accepted view, a pending flag, and a plain error. A stale body is ignored.
 * Side effects: `POST /api/capital-studio`. The previous request is aborted.
 */
export function useCapitalStudio(query: StudioQuery): {
  studio: StudioView | null;
  pending: boolean;
  error: string | null;
} {
  const [studio, setStudio] = useState<StudioView | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latestId = useRef("");
  const symbols = [...(query.protectedSymbols ?? [])].sort().join(",");
  const shock = query.marketShockPct;
  const excludeBorrowing = query.excludeBorrowing === true;
  const queryKey = `${shock}:${symbols}:${excludeBorrowing ? "1" : "0"}`;
  const [inflightKey, setInflightKey] = useState(queryKey);
  if (inflightKey !== queryKey) {
    setInflightKey(queryKey);
    setPending(true);
  }

  useEffect(() => {
    const requestId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    latestId.current = requestId;
    const controller = new AbortController();
    void fetch("/api/capital-studio", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requestId,
        marketShockPct: shock,
        protectedSymbols: symbols.length > 0 ? symbols.split(",") : [],
        excludeBorrowing,
      }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const body: unknown = await response.json();
        if (!response.ok) {
          throw new Error("The studio could not recompute.");
        }
        return body as StudioView;
      })
      .then((body) => {
        if (!acceptStudioResponse(requestId, latestId.current, body.requestId)) return;
        setStudio(body);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        if (latestId.current !== requestId) return;
        setError(
          caught instanceof Error
            ? caught.message
            : "The studio could not recompute. The last figures stay on screen.",
        );
      })
      .finally(() => {
        if (latestId.current === requestId) setPending(false);
      });
    return () => controller.abort();
  }, [shock, symbols, excludeBorrowing]);

  return { studio, pending, error };
}
