/**
 * @module
 * Subscribes to `prefers-reduced-motion`.
 * Instant states replace path draws, staggers, and number tweens.
 */
"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function snapshot(): boolean {
  if (typeof window.matchMedia !== "function") return false;
  return window.matchMedia(QUERY).matches;
}

function serverSnapshot(): boolean {
  return false;
}

/**
 * Reads whether motion should collapse.
 *
 * @returns True when the user prefers reduced motion. False on the server and when `matchMedia` is unavailable.
 * Side effects: subscribes to the media query and re-renders when it changes.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
