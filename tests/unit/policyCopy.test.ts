import { describe, expect, it } from "vitest";
import {
  humanizeEngineText,
  policyErrorCopy,
  provenancePanelLabel,
  provenancePriceLabel,
} from "@/components/demo/policyCopy";

describe("policy copy", () => {
  it("turns a policy code into a sentence", () => {
    expect(policyErrorCopy("POLICY_ASSET_PROTECTED")).toMatch(/protected/i);
    expect(policyErrorCopy("POLICY_MIN_HOLDING")).toMatch(/minimum/i);
    expect(policyErrorCopy("POLICY_AMBIGUOUS_ASSET")).toMatch(/Choose the holding/i);
    expect(policyErrorCopy("NOT_A_CODE")).toBeNull();
  });

  it("replaces a message that contains a known code", () => {
    expect(humanizeEngineText("POLICY_CONFIRMATION_REQUIRED")).toMatch(/confirmation/i);
    expect(humanizeEngineText("Refused with POLICY_MIN_HOLDING.")).toMatch(/minimum/i);
    expect(humanizeEngineText("The draft was not created.")).toBe("The draft was not created.");
  });

  it("names fixture and live in words", () => {
    const fixture = [
      provenancePriceLabel("fixture", "scenario"),
      provenancePriceLabel("fixture", "stale"),
      provenancePriceLabel("fixture", "unavailable"),
      provenancePanelLabel("fixture"),
      provenancePanelLabel(null),
    ];
    for (const label of fixture) {
      expect(label.toLowerCase()).not.toContain("live");
      expect(label.toLowerCase()).toContain("fixture");
    }
    expect(provenancePriceLabel("live", "scenario")).toBe("Live quote");
    expect(provenancePriceLabel("live", "stale")).toBe("Stale live quote");
    expect(provenancePriceLabel("live", "unavailable")).toBe("Live price unavailable");
    expect(provenancePanelLabel("live")).toBe("Live quotes");
  });
});
