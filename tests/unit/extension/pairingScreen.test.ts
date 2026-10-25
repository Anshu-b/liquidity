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

  it("describes the sample accounts and does not name a persona", () => {
    const card =
      "Uses a sample workspace. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.";
    const studio =
      "Uses a sample workspace. It has checking, savings, a brokerage account, crypto, and a line of credit. Your real accounts are never connected.";
    expect(pairingNote("jeronimo", "alex")).toBe(card);
    expect(pairingNote("custom", "alex")).toBe(card);
    expect(pairingNote("jordan", "alex")).toBe(card);
    expect(pairingNote("jordan", "jordan")).toBe(studio);
    expect(pairingNote("ishayu", "jordan")).toBe(studio);
    for (const note of [card, studio]) {
      expect(note).not.toMatch(/\bAlex\b/);
      expect(note).not.toMatch(/\bJordan\b/);
    }
  });

  it("states minutes left and not a clock time", () => {
    const now = Date.parse("2026-10-25T10:00:00.000Z");
    expect(formatPairExpiry("2026-10-25T10:05:00.000Z", now)).toBe("in 5 minutes");
    expect(formatPairExpiry("2026-10-25T10:01:00.000Z", now)).toBe("in 1 minute");
    expect(formatPairExpiry("2026-10-25T09:59:00.000Z", now)).toBe("in less than a minute");
    expect(formatPairExpiry("not-a-time", now)).toBe("soon");
    expect(formatPairExpiry("2026-10-25T10:05:00.000Z", now)).not.toMatch(/\d{1,2}:\d{2}|AM|PM/);
  });
});
