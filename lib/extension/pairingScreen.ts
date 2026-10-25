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

const SCREEN_NAME: Record<PairingScreen, string> = {
  alex: "Alex",
  jordan: "Jordan",
  jeronimo: "Jeronimo",
  ishayu: "Ishayu",
  custom: "Your situation",
};

/**
 * Why a screen cannot pair its own books.
 * The workspace name is filled from the code's `personaId`, not from this text.
 */
const FALLBACK_REASON: Record<PairingScreen, string | null> = {
  alex: null,
  jordan: null,
  jeronimo:
    "Jeronimo has no pairing workspace. The closest seeded session is a card, checking, savings, and a brokerage.",
  ishayu:
    "Ishayu has no pairing workspace. The closest seeded session is this studio's Capital Studio books.",
  custom:
    "This sandbox has no pairing workspace yet. The closest seeded session is the purchase-preview workspace.",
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
 * Jeronimo is a card-and-cash purchase, closer to Alex than to Jordan's $40,000 studio.
 * Ishayu is the Capital Studio screen, whose only seed is Jordan.
 * The custom sandbox has no seed, so it uses Alex until one exists.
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
 * @param screen - Who the page is showing.
 * @param personaId - Workspace on the code, from `POST /api/extension/pair/start`.
 * @returns A scope line. When the screen has no seed, it names both the screen and the workspace.
 * Side effects: none.
 */
export function pairingNote(screen: PairingScreen, personaId: DemoPersonaId): string {
  const mapped = pairingWorkspaceForScreen(screen);
  const workspace = personaId === "alex" ? "Alex" : "Jordan";
  const screenName = SCREEN_NAME[screen];
  if (personaId !== mapped.personaId) {
    return `This screen is ${screenName}. This code is for ${workspace}'s fictional workspace.`;
  }
  if (!mapped.fallback) {
    return `Scoped to ${workspace}'s fictional workspace.`;
  }
  const reason = FALLBACK_REASON[screen];
  return `This screen is ${screenName}. ${reason} This code is for ${workspace}'s fictional workspace.`;
}
