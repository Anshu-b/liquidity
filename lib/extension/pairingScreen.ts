/**
 * @module
 * Maps the persona on screen to a seeded pairing workspace.
 *
 * Session create accepts only `alex` and `jordan`. Jeronimo, Ishayu, and the
 * custom sandbox are screens, not seeds. This module does not mint a code and
 * does not read a cookie.
 */
import type { DemoPersonaId } from "@/lib/contracts";

/** Screens that can ask for a pairing code. */
export const PAIRING_SCREENS = ["alex", "jordan", "jeronimo", "ishayu", "custom"] as const;

/** A demo screen. Not every value is a `DemoPersonaId`. */
export type PairingScreen = (typeof PAIRING_SCREENS)[number];

/** Seeded workspace a screen pairs, and whether that seed is a stand-in. */
export interface PairingWorkspace {
  /** Session the code is minted for. `alex` or `jordan` only. */
  personaId: DemoPersonaId;
  /** True when this screen has no seed of its own. */
  fallback: boolean;
}

/**
 * Judge-facing description of the seeded books.
 * The words name the screen on display. They do not name the seed id.
 */
const SCREEN_NOTE: Record<PairingScreen, string> = {
  jeronimo:
    "Jeronimo's sample workspace. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.",
  alex: "Jeronimo's sample workspace. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.",
  ishayu:
    "Ishayu's sample workspace. It has checking, savings, a brokerage account, crypto, and a line of credit. Your real accounts are never connected.",
  jordan:
    "Ishayu's sample workspace. It has checking, savings, a brokerage account, crypto, and a line of credit. Your real accounts are never connected.",
  custom:
    "Your sandbox. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.",
};

/**
 * Reads a screen name from an untrusted JSON value.
 *
 * @param value - The `screen` field. Anything else is rejected.
 * @returns The screen, or null when the value is not one of {@link PAIRING_SCREENS}.
 * Side effects: none.
 */
export function parsePairingScreen(value: unknown): PairingScreen | null {
  return PAIRING_SCREENS.find((screen) => screen === value) ?? null;
}

/**
 * Chooses the seeded workspace for the persona on screen.
 *
 * @param screen - Who the page is showing.
 * @returns The session to open. `fallback` is true for Jeronimo, Ishayu, and the custom sandbox.
 * Jeronimo is a card-and-cash purchase, closer to the card-and-brokerage seed than to the $40,000 studio.
 * Ishayu is the Capital Studio screen. Its seed id is `jordan`.
 * The custom sandbox has no seed, so it uses the card-and-brokerage seed until one exists.
 * Side effects: none.
 */
export function pairingWorkspaceForScreen(screen: PairingScreen): PairingWorkspace {
  switch (screen) {
    case "alex":
      return { personaId: "alex", fallback: false };
    case "jordan":
      return { personaId: "jordan", fallback: false };
    case "ishayu":
      return { personaId: "jordan", fallback: true };
    case "jeronimo":
      return { personaId: "alex", fallback: true };
    case "custom":
      return { personaId: "alex", fallback: true };
  }
}

/**
 * Sentence under the pairing code.
 *
 * @param screen - Who the page is showing. Jeronimo, Ishayu, and your sandbox are named here.
 * @param _personaId - Workspace on the code, from `POST /api/extension/pair/start`. The sentence does not print it.
 * @returns The sample accounts that code can preview. It does not include Alex or Jordan.
 * Side effects: none.
 */
export function pairingNote(screen: PairingScreen, _personaId: DemoPersonaId): string {
  return SCREEN_NOTE[screen];
}

/**
 * Relative expiry for the pairing popover.
 *
 * @param iso - `expiresAt` from `POST /api/extension/pair/start`, an ISO timestamp.
 * @param now - Clock in milliseconds. Defaults to `Date.now()`.
 * @returns `in N min`, or `soon` when `iso` is not a time. A partial minute counts as one.
 *   It does not include a clock time. Does not throw.
 * Side effects: none.
 */
export function formatPairExpiry(iso: string, now = Date.now()): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "soon";
  const minutes = Math.max(1, Math.ceil((parsed - now) / 60_000));
  return `in ${minutes} min`;
}
