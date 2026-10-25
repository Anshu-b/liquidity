/**
 * Screen-to-workspace mapping for extension pairing.
 * No gateway and no cookie.
 */
import { describe, expect, it } from "vitest";
import {
  formatPairExpiry,
  pairingNote,
  pairingWorkspaceForScreen,
  parsePairingScreen,
} from "@/lib/extension/pairingScreen";

describe("pairing screen", () => {
  it("keeps seeded screens and falls back for the others", () => {
    expect(pairingWorkspaceForScreen("alex")).toEqual({ personaId: "alex", fallback: false });
    expect(pairingWorkspaceForScreen("jordan")).toEqual({ personaId: "jordan", fallback: false });
    expect(pairingWorkspaceForScreen("jeronimo")).toEqual({ personaId: "alex", fallback: true });
    expect(pairingWorkspaceForScreen("ishayu")).toEqual({ personaId: "jordan", fallback: true });
    expect(pairingWorkspaceForScreen("custom")).toEqual({ personaId: "alex", fallback: true });
    expect(parsePairingScreen("guest")).toBeNull();
    expect(parsePairingScreen("jeronimo")).toBe("jeronimo");
  });

  it("names the screen and does not name Alex or Jordan", () => {
    const jeronimo =
      "Jeronimo's sample workspace. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.";
    const ishayu =
      "Ishayu's sample workspace. It has checking, savings, a brokerage account, crypto, and a line of credit. Your real accounts are never connected.";
    const sandbox =
      "Your sandbox. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.";
    expect(pairingNote("jeronimo", "alex")).toBe(jeronimo);
    expect(pairingNote("alex", "alex")).toBe(jeronimo);
    expect(pairingNote("ishayu", "jordan")).toBe(ishayu);
    expect(pairingNote("jordan", "jordan")).toBe(ishayu);
    expect(pairingNote("custom", "alex")).toBe(sandbox);
    for (const screen of ["alex", "jordan", "jeronimo", "ishayu", "custom"] as const) {
      expect(pairingNote(screen, "alex")).not.toMatch(/\bAlex\b|\bJordan\b/);
      expect(pairingNote(screen, "jordan")).not.toMatch(/\bAlex\b|\bJordan\b/);
    }
  });

  it("states minutes left and not a clock time", () => {
    const now = Date.parse("2026-10-25T10:00:00.000Z");
    expect(formatPairExpiry("2026-10-25T10:10:00.000Z", now)).toBe("in 10 min");
    expect(formatPairExpiry("2026-10-25T10:05:00.000Z", now)).toBe("in 5 min");
    expect(formatPairExpiry("2026-10-25T10:01:00.000Z", now)).toBe("in 1 min");
    expect(formatPairExpiry("2026-10-25T09:59:00.000Z", now)).toBe("in 1 min");
    expect(formatPairExpiry("not-a-time", now)).toBe("soon");
    expect(formatPairExpiry("2026-10-25T10:10:00.000Z", now)).not.toMatch(
      /\d{1,2}:\d{2}|AM|PM|minutes/,
    );
  });
});
