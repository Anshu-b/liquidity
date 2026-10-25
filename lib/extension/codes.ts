/**
 * @module
 * Pairing-code alphabet and lifetimes.
 *
 * The code is shown once and stored as a hash. This module does not hash, does
 * not touch Convex, and does not read the environment.
 */

/** Crockford-like alphabet: 32 characters, no I, O, 0, or 1. 256 is divisible by 32. */
export const PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Single-use pairing code lifetime. Five minutes, in milliseconds. */
export const PAIRING_CODE_TTL_MS = 5 * 60 * 1000;

/** Read-only extension capability lifetime. One hour, in milliseconds. */
export const EXTENSION_CAPABILITY_TTL_MS = 60 * 60 * 1000;

/** How many pairing codes one demo session may mint in {@link PAIRING_START_WINDOW_MS}. */
export const PAIRING_START_LIMIT = 5;

/** Rolling window for {@link PAIRING_START_LIMIT}, in milliseconds. */
export const PAIRING_START_WINDOW_MS = 10 * 60 * 1000;

/** How many code exchanges one extension origin may attempt in {@link PAIRING_COMPLETE_WINDOW_MS}. */
export const PAIRING_COMPLETE_LIMIT = 8;

/** Rolling window for {@link PAIRING_COMPLETE_LIMIT}, in milliseconds. */
export const PAIRING_COMPLETE_WINDOW_MS = 10 * 60 * 1000;

/**
 * Draws an 8-character pairing code.
 *
 * @returns The compact code, uppercase, with no dash. Display it with `formatPairingCode`.
 * @throws If the platform CSPRNG is unavailable.
 * Side effects: reads the CSPRNG. Does not store the code.
 */
export function drawPairingCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let compact = "";
  for (const byte of bytes) {
    compact += PAIRING_ALPHABET[byte % PAIRING_ALPHABET.length];
  }
  return compact;
}

/**
 * Normalizes a typed pairing code.
 *
 * @param input - Raw text, with or without a dash or spaces. Not logged by this function.
 * @returns The 8-character compact code, or null when the length or alphabet is wrong.
 * Side effects: none.
 */
export function normalizePairingCode(input: string): string | null {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.length !== 8) return null;
  for (const char of compact) {
    if (!PAIRING_ALPHABET.includes(char)) return null;
  }
  return compact;
}

/**
 * Formats a compact code for display.
 *
 * @param compact - Eight characters from {@link PAIRING_ALPHABET}.
 * @returns `XXXX-XXXX`.
 * @throws If `compact` is not 8 characters.
 * Side effects: none.
 */
export function formatPairingCode(compact: string): string {
  if (compact.length !== 8) {
    throw new Error("Pairing code must be 8 characters.");
  }
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}
