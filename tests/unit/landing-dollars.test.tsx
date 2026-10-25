/**
 * @vitest-environment jsdom
 *
 * Homepage balances come from the fixtures. Whole dollars omit `.00`.
 * A remainder such as `$0.05` stays. This does not render Capital Studio.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import HomePage from "@/app/page";
import { formatIllustrationUsd } from "@/components/landing/format";
import { alexOracle, alexPersona, jordanOracle } from "@/lib/demo";
import { JERONIMO_PURCHASE_CENTS, jeronimoPersona } from "@/lib/demo/jeronimo/fixture";

const TRAILING_WHOLE = /\$[\d,]+\.00\b/;

describe("homepage dollar display", () => {
  let root: Root | undefined;

  afterEach(() => {
    root?.unmount();
    document.body.replaceChildren();
  });

  it("drops .00 on whole dollars and keeps cents on a remainder", () => {
    expect(formatIllustrationUsd(5)).toBe("$0.05");
    expect(formatIllustrationUsd(21_150)).toBe("$211.50");
    expect(formatIllustrationUsd(19_499)).toBe("$194.99");
    expect(formatIllustrationUsd(180_000)).toBe("$1,800");
    expect(formatIllustrationUsd(-20_000)).toBe("-$200");
  });

  it("renders the whole landing page with no balance ending in .00", async () => {
    const checking = alexPersona.accounts.find((account) => account.id === "alex-checking");
    const savings = alexPersona.accounts.find((account) => account.id === "alex-savings");
    const card = alexPersona.obligations.find((item) => item.id === "alex-card-statement");
    const invested = jeronimoPersona.accounts.find(
      (account) => account.id === "jeronimo-brokerage",
    );
    const statementCents = card?.amountCents;
    const quoted = [
      checking?.balanceCents,
      savings?.balanceCents,
      alexOracle.savingsFloorCents,
      alexOracle.onTimePayroll.paycheckCents,
      statementCents,
      invested?.marketValueCents,
      JERONIMO_PURCHASE_CENTS,
      jordanOracle.needCents,
    ];
    if (quoted.some((amount) => amount === undefined) || statementCents === undefined) {
      throw new Error("Landing fixtures are missing a quoted balance.");
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(<HomePage />);
    });

    const text = container.textContent ?? "";
    expect(text).not.toMatch(TRAILING_WHOLE);
    for (const amount of quoted) {
      if (amount === undefined) continue;
      expect(text).toContain(formatIllustrationUsd(amount));
    }
    const statement = container.querySelector("[data-testid=hero-statement-amount]");
    expect(statement?.className).toContain("text-3xl");
    expect(statement?.textContent).toBe(formatIllustrationUsd(statementCents));
  });
});
