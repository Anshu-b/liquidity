/**
 * Custom sandbox. Every case goes through `analyzeCustomSituation`.
 * Presets only fill inputs.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analyzeCustomSituation } from "@/lib/custom/analyze";
import {
  CUSTOM_MAX_BODY_CHARS,
  CUSTOM_RATE_LIMIT,
  handleCustomAnalyze,
  resetCustomSlots,
} from "@/lib/custom/handle";
import {
  decodeSituation,
  defaultSituation,
  encodeSituation,
  losAngelesDate,
  presetSituation,
  setScenarioAsOfForTests,
  situationIssues,
  type CustomSituation,
} from "@/lib/custom/situation";

const BANNED = /\b(funded|safe|approved)\b/i;

function viewOf(situation: CustomSituation, marketShock: 0 | 0.25 = 0) {
  const result = analyzeCustomSituation({ situation, marketShock });
  expect(result.ok, JSON.stringify(result)).toBe(true);
  if (!result.ok) throw new Error("unreachable");
  return result.view;
}

function publicText(view: ReturnType<typeof viewOf>): string {
  return [
    view.headline,
    view.recommendation,
    view.disclaimer,
    view.stressNote ?? "",
    ...view.addedCosts.map((row) => row.label),
    ...view.flows.map((row) => row.label),
    ...view.alternatives.flatMap((row) => [row.title, row.reason]),
    ...view.developer.facts,
  ].join("\n");
}

describe("custom situation planner", () => {
  beforeEach(() => setScenarioAsOfForTests("2026-10-24"));
  afterEach(() => setScenarioAsOfForTests(null));

  it("pays a $25 purchase from checking on the scenario day", () => {
    const situation = presetSituation("small");
    expect(situation.expenses[0]).toMatchObject({
      kind: "one_time",
      amountCents: 2_500,
      dueDate: "2026-10-24",
    });
    const view = viewOf(situation);
    expect(view.feasible).toBe(true);
    expect(view.purchaseCents).toBe(2_500);
    expect(view.usesSale).toBe(false);
    expect(view.usesBorrowing).toBe(false);
    expect(view.recommendation).toContain("Pay $25 from checking today");
    expect(view.recommendation).not.toContain("has not arrived");
    expect(view.flows.map((flow) => flow.date)).toEqual(["October 24, 2026"]);
    expect(view.flows.some((flow) => flow.kind === "cash" && flow.label === "Checking")).toBe(true);
    expect(view.flows.every((flow) => flow.kind === "cash")).toBe(true);
    expect(view.flows.reduce((sum, flow) => sum + flow.amountCents, 0)).toBe(2_500);
    expect(view.alternatives.map((row) => row.title)).not.toContain(view.mixLabel);
    expect(publicText(view)).not.toMatch(BANNED);
  });

  it("shows the cash and income legs for the default situation", () => {
    const view = viewOf(defaultSituation());
    expect(view.feasible).toBe(true);
    expect(view.conditional).toBe(true);
    expect(view.asOfLabel).toBe("October 24, 2026");
    expect(view.dueLines).toEqual([
      { label: "Purchase", cents: 240_000 },
      { label: "Card balance", cents: 90_000 },
      { label: "Rent ×6", cents: 1_140_000 },
    ]);
    expect(view.purchaseCents).toBe(1_470_000);
    expect(view.netWorthCents).toBe(6_060_000);
    expect(view.headline).toBe("Judge can pay this from cash, upcoming paychecks, and a bonus.");
    expect(view.recommendation).toContain("cash, upcoming paychecks, and a bonus");
    expect(view.recommendation).not.toContain("has not arrived");
    expect(view.headline).not.toContain("has not arrived");
    expect(view.targetLabel).toBe("Bills");
    expect(view.targetCents).toBe(view.purchaseCents);
    expect(view.flows.some((flow) => flow.kind === "cash" && flow.label === "Checking")).toBe(true);
    expect(view.flows.some((flow) => flow.kind === "income")).toBe(true);
    expect(view.flows.some((flow) => flow.note === "paycheck arrives")).toBe(true);
    expect(view.flows.some((flow) => flow.note === "bonus arrives")).toBe(true);
    expect(view.alternatives.map((row) => row.title)).not.toContain(view.mixLabel);
    expect(view.alternatives.every((row) => row.reason.length > 0)).toBe(true);
    expect(publicText(view)).not.toMatch(BANNED);
  });

  it("reports a $10,000,000 bill on a $1,000 balance sheet as a shortfall", () => {
    const situation = presetSituation("impossible");
    const view = viewOf(situation);
    expect(view.netWorthCents).toBe(100_000);
    expect(view.purchaseCents).toBe(1_000_000_000);
    expect(view.feasible).toBe(false);
    expect(view.shortfallCents).not.toBeNull();
    expect(view.shortfallCents ?? 0).toBeGreaterThan(500_000_000);
    expect(view.totalCents).toBeNull();
    expect(view.headline).toContain("The shortfall is $9,999,000");
    expect(view.recommendation).toContain("Everything available, $1,000,");
    expect(view.recommendation).toContain("would still leave $9,999,000 unpaid");
    expect(view.recommendation).not.toContain("shortfall");
    expect(view.flows.map((flow) => flow.date)).toEqual([
      "October 24, 2026",
      "November 17, 2026",
      "November 17, 2026",
    ]);
    expect(view.flows.map((flow) => flow.note)).toEqual([
      "already in checking",
      "transfer settles",
      "sale settles",
    ]);
    expect(view.alternatives.map((row) => row.title)).not.toContain(view.mixLabel);
    expect(new Set(view.alternatives.map((row) => row.title)).size).toBe(view.alternatives.length);
    expect(publicText(view)).not.toMatch(BANNED);
  });

  it("sells for a tight cash purchase when borrowing is turned off", () => {
    const situation = presetSituation("small");
    situation.checkingCents = 80_000;
    situation.savingsCents = 40_000;
    situation.cushionCents = 50_000;
    situation.cards = [];
    situation.paychecks = [];
    situation.otherInflows = [];
    situation.holdings = [
      {
        id: "holding-free",
        type: "stock",
        name: "Free lot",
        valueCents: 800_000,
        costBasisCents: 300_000,
        holdingPeriod: "short",
        protect: false,
      },
      {
        id: "holding-locked",
        type: "stock",
        name: "Locked lot",
        valueCents: 1_000_000,
        costBasisCents: 900_000,
        holdingPeriod: "long",
        protect: true,
      },
    ];
    situation.advanced = { ...situation.advanced, securitiesLtv: 0, propertyLtv: 0 };
    situation.expenses = [
      {
        id: "expense-party",
        kind: "card_purchase",
        title: "Party",
        amountCents: 240_000,
        payoffBy: "2026-11-20",
      },
    ];
    const view = viewOf(situation);
    expect(view.feasible).toBe(true);
    expect(view.usesSale).toBe(true);
    expect(view.usesBorrowing).toBe(false);
    expect(view.recommendation).toContain("sale");
  });

  it("borrows against investments for a tuition-sized bill", () => {
    const view = viewOf(presetSituation("tuition"));
    expect(view.feasible).toBe(true);
    expect(view.purchaseCents).toBe(4_000_000);
    expect(view.usesBorrowing).toBe(true);
    expect(view.usesSale).toBe(false);
    expect(view.recommendation).toContain("borrowing");
    expect(view.conditional).toBe(false);
    expect(view.flows.length).toBeGreaterThan(0);
    expect(view.targetLabel).toBe("International tuition");
    expect(view.targetCents).toBe(view.purchaseCents);
    const added = view.addedCosts.reduce((sum, cost) => sum + cost.cents, 0);
    expect(added).toBeGreaterThan(0);
    expect(view.totalCents).toBe(view.purchaseCents + added);
    expect(view.addedCosts.map((cost) => cost.label)).toEqual(
      expect.arrayContaining(["Interest", "Forgone yield"]),
    );
    expect(`${view.targetLabel} ${view.headline}`).not.toMatch(/amount due/i);
    expect(view.alternatives.map((row) => row.title)).not.toContain(view.mixLabel);
    expect(publicText(view)).not.toMatch(BANNED);
  });

  it("borrows against a property when securities are not eligible", () => {
    const situation = presetSituation("small");
    situation.checkingCents = 50_000;
    situation.savingsCents = 0;
    situation.cushionCents = 0;
    situation.cards = [];
    situation.paychecks = [];
    situation.otherInflows = [];
    situation.holdings = [
      {
        id: "holding-home",
        type: "property",
        name: "Home",
        valueCents: 20_000_000,
        costBasisCents: 20_000_000,
        holdingPeriod: "long",
        protect: false,
      },
    ];
    situation.advanced = { ...situation.advanced, securitiesLtv: 0, propertyLtv: 0.6 };
    situation.expenses = [
      {
        id: "expense-roof",
        kind: "one_time",
        title: "Roof",
        amountCents: 4_000_000,
        dueDate: "2026-12-15",
      },
    ];
    const view = viewOf(situation);
    expect(view.feasible).toBe(true);
    expect(view.usesBorrowing).toBe(true);
    expect(view.usesSale).toBe(false);
    expect(view.flows.some((flow) => flow.label.includes("Home"))).toBe(true);
  });

  it("follows the inputs instead of a fixed amount", () => {
    const small = presetSituation("small");
    const first = viewOf(small);
    const tweaked: CustomSituation = {
      ...small,
      expenses: [
        {
          id: "expense-small",
          kind: "card_purchase",
          title: "Small purchase",
          amountCents: 2_600,
          payoffBy: "2026-11-20",
        },
      ],
    };
    const second = viewOf(tweaked);
    expect(first.purchaseCents).toBe(2_500);
    expect(second.purchaseCents).toBe(2_600);
  });

  it("rejects past dates, negatives, and huge numbers without planning", () => {
    const past = defaultSituation();
    past.expenses = [
      {
        id: "expense-past",
        kind: "one_time",
        title: "Old bill",
        amountCents: 2_500,
        dueDate: "2020-01-01",
      },
    ];
    const pastResult = analyzeCustomSituation({ situation: past, marketShock: 0 });
    expect(pastResult.ok).toBe(false);
    if (!pastResult.ok) {
      expect(pastResult.fields.some((field) => field.message.includes("before October 24"))).toBe(
        true,
      );
    }

    const negative = defaultSituation();
    negative.checkingCents = -1;
    expect(situationIssues(negative).some((field) => field.path === "checkingCents")).toBe(true);

    const huge = defaultSituation();
    huge.expenses = [
      {
        id: "expense-huge",
        kind: "one_time",
        title: "Too big",
        amountCents: 100_000_000_001,
        dueDate: "2026-11-20",
      },
    ];
    expect(
      situationIssues(huge).some((field) => field.message.includes("under $1,000,000,000")),
    ).toBe(true);
  });

  it("stays finite when holdings are protected, income is empty, or lists are empty", () => {
    const locked = presetSituation("tuition");
    locked.holdings = locked.holdings.map((holding) => ({ ...holding, protect: true }));
    locked.paychecks = [];
    locked.otherInflows = [];
    const lockedView = viewOf(locked);
    expect(lockedView.feasible).toBe(false);
    expect(lockedView.usesSale).toBe(false);
    expect(lockedView.usesBorrowing).toBe(false);
    expect(Number.isFinite(lockedView.shortfallCents)).toBe(true);
    expect(publicText(lockedView)).not.toMatch(BANNED);

    const quiet = defaultSituation();
    quiet.holdings = [];
    quiet.cards = [];
    quiet.paychecks = [];
    quiet.otherInflows = [];
    quiet.expenses = [];
    const idle = viewOf(quiet);
    expect(idle.idle).toBe(true);
    expect(idle.shortfallCents).toBeNull();
    expect(publicText(idle)).not.toMatch(BANNED);

    const zeroCash = presetSituation("small");
    zeroCash.checkingCents = 0;
    zeroCash.savingsCents = 0;
    zeroCash.cushionCents = 0;
    const zeroView = viewOf(zeroCash);
    expect(Number.isFinite(zeroView.purchaseCents)).toBe(true);
    expect(publicText(zeroView)).not.toContain("NaN");
  });

  it("reruns under a 25% drop and round-trips through the query encoding", () => {
    const calm = viewOf(defaultSituation());
    const dropped = viewOf(defaultSituation(), 0.25);
    expect(calm.netWorthCents).toBe(6_060_000);
    expect(dropped.netWorthCents).toBe(5_085_000);
    expect(dropped.stressActive).toBe(true);
    expect(dropped.recommendation).toBe(calm.recommendation);

    const situation = presetSituation("tuition");
    const stressed = viewOf(situation, 0.25);
    expect(stressed.stressActive).toBe(true);
    expect(stressed.stressNote).toBeTruthy();
    const encoded = encodeSituation(situation);
    expect(decodeSituation(encoded)?.expenses[0]?.id).toBe("expense-tuition");
    expect(decodeSituation("not-json")).toBeNull();
  });
});

describe("sandbox calendar", () => {
  afterEach(() => setScenarioAsOfForTests(null));

  it("uses the Los Angeles calendar day, including just before midnight there", () => {
    expect(losAngelesDate(new Date("2026-10-25T06:30:00.000Z"))).toBe("2026-10-24");
    expect(losAngelesDate(new Date("2026-10-25T07:30:00.000Z"))).toBe("2026-10-25");
  });

  it("builds preset dates from an injected day", () => {
    setScenarioAsOfForTests("2026-10-25");
    const situation = defaultSituation();
    expect(situation.cards[0]?.dueDate).toBe("2026-11-19");
    expect(situation.paychecks[0]?.nextDate).toBe("2026-11-07");
    expect(situation.expenses[0]).toMatchObject({ payoffBy: "2026-11-21" });
    expect(situation.expenses[1]).toMatchObject({ dueDate: "2026-11-03" });
    const small = presetSituation("small");
    expect(small.expenses[0]).toMatchObject({ kind: "one_time", dueDate: "2026-10-25" });
    expect(viewOf(small).recommendation).toContain("Pay $25 from checking today");
    expect(viewOf(small).asOfLabel).toBe("October 25, 2026");
  });
});

describe("custom analyze route", () => {
  it("caps the body, rate-limits, and does not open CORS", async () => {
    resetCustomSlots();
    const key = "203.0.113.25";
    const headers = {
      "content-type": "application/json",
      "x-forwarded-for": key,
      origin: "https://evil.test",
    };
    const oversized = await handleCustomAnalyze(
      new Request("http://localhost/api/custom/analyze", {
        method: "POST",
        headers,
        body: "x".repeat(CUSTOM_MAX_BODY_CHARS + 1),
      }),
    );
    expect(oversized.status).toBe(413);
    expect(oversized.headers.get("access-control-allow-origin")).toBeNull();

    for (let index = 0; index < CUSTOM_RATE_LIMIT; index += 1) {
      const response = await handleCustomAnalyze(
        new Request("http://localhost/api/custom/analyze", {
          method: "POST",
          headers,
          body: "{}",
        }),
      );
      expect(response.status).toBe(400);
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
    }
    const blocked = await handleCustomAnalyze(
      new Request("http://localhost/api/custom/analyze", {
        method: "POST",
        headers,
        body: "{}",
      }),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("access-control-allow-origin")).toBeNull();

    resetCustomSlots();
    const ok = await handleCustomAnalyze(
      new Request("http://localhost/api/custom/analyze", {
        method: "POST",
        headers,
        body: JSON.stringify({ situation: presetSituation("small"), marketShock: 0 }),
      }),
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { usesBorrowing: boolean; usesSale: boolean };
    expect(body.usesBorrowing).toBe(false);
    expect(body.usesSale).toBe(false);
    expect(ok.headers.get("access-control-allow-origin")).toBeNull();
    resetCustomSlots();
  });
});
