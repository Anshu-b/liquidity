/**
 * Screen-to-workspace mapping for extension pairing.
 * No gateway and no cookie.
 */
import { describe, expect, it } from "vitest";
import {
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
});
