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

  it("names the screen when the code uses another workspace", () => {
    expect(pairingNote("jordan", "jordan")).toBe("Scoped to Jordan's fictional workspace.");
    expect(pairingNote("jeronimo", "alex")).toContain("Jeronimo has no pairing workspace");
    expect(pairingNote("jeronimo", "alex")).toContain("Alex's fictional workspace");
    expect(pairingNote("ishayu", "jordan")).toContain("Ishayu has no pairing workspace");
    expect(pairingNote("ishayu", "jordan")).toContain("Jordan's fictional workspace");
    expect(pairingNote("custom", "alex")).toContain("no pairing workspace yet");
    expect(pairingNote("jordan", "alex")).toBe(
      "This screen is Jordan. This code is for Alex's fictional workspace.",
    );
  });
});
