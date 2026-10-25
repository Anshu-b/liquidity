/**
 * @module
 * Inputs for the custom sandbox on `/demo?studio=custom`.
 *
 * Money is integer cents. Rates are decimals (`0.079` is 7.9%). Dates are
 * `YYYY-MM-DD`. The sandbox clock is today's date in America/Los_Angeles.
 * This module does not import the finance engine. The browser and the route
 * share the schema. `analyzeCustomSituation` is the only planner.
 */
import { z } from "zod";

/** Pins the sandbox calendar. Production leaves this null. */
let clockOverride: string | null = null;

/**
 * Calendar date in America/Los_Angeles.
 *
 * @param now - Instant to read. Defaults to the current time.
 * @returns `YYYY-MM-DD`. A timezone west or east of Los Angeles does not change the day.
 * Side effects: none.
 */
export function losAngelesDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) return "1970-01-01";
  return `${year}-${month}-${day}`;
}

/**
 * The sandbox's as-of date.
 *
 * @returns The injected test date, or today's date in America/Los_Angeles.
 * Side effects: none.
 */
export function scenarioAsOf(): string {
  return clockOverride ?? losAngelesDate();
}

/**
 * Pins the sandbox calendar so a test does not follow the wall clock.
 *
 * @param iso - `YYYY-MM-DD`, or null to use Los Angeles today again.
 * @returns Nothing.
 * Side effects: later `scenarioAsOf` calls return this date until cleared.
 */
export function setScenarioAsOfForTests(iso: string | null): void {
  clockOverride = iso;
}

/** How far a custom plan looks ahead. Matches the engine's 180-day horizon. */
export const SCENARIO_HORIZON_DAYS = 180;

/** Largest amount the sandbox will plan, in cents. One billion dollars. */
export const MAX_CENTS = 100_000_000_000;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * Adds calendar days on the scenario clock.
 *
 * @param iso - `YYYY-MM-DD`. The caller validates it.
 * @param days - Whole days. Negative counts backward.
 * @returns The resulting `YYYY-MM-DD`, using UTC so a timezone cannot shift the day.
 * Side effects: none.
 */
export function addScenarioDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Adds calendar months, clamping the day to the target month.
 *
 * @param iso - `YYYY-MM-DD`.
 * @param months - Whole months. Negative counts backward.
 * @returns The resulting `YYYY-MM-DD`.
 * Side effects: none.
 */
export function addScenarioMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const cursor = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1 + months, 1));
  const dim = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
  const clamped = Math.min(day ?? 1, dim);
  const result = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), clamped));
  const y = result.getUTCFullYear();
  const m = String(result.getUTCMonth() + 1).padStart(2, "0");
  const d = String(result.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Last day the custom planner will schedule.
 *
 * @param asOf - Scenario clock. Defaults to `scenarioAsOf()`.
 * @returns The date `SCENARIO_HORIZON_DAYS` later.
 * Side effects: none.
 */
export function scenarioHorizonEnd(asOf: string = scenarioAsOf()): string {
  return addScenarioDays(asOf, SCENARIO_HORIZON_DAYS);
}

/** Days after the scenario clock. The same day always builds the same books. */
const CARD_DUE_OFFSET = 25;
const PAYCHECK_OFFSET = 13;
const BONUS_OFFSET = 32;
const PURCHASE_OFFSET = 27;
const RENT_OFFSET = 9;
const TUITION_DUE_OFFSET = 52;
const TUITION_PAY_OFFSET = 67;

/**
 * Formats a scenario date in English without using the host timezone.
 *
 * @param iso - `YYYY-MM-DD`.
 * @returns A date such as `October 24, 2026`, or the original text when it is not a date.
 * Side effects: none.
 */
export function formatScenarioDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return iso;
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

/**
 * Rounds cents to a dollar string. The engine stays in cents.
 *
 * @param amountCents - Integer cents. A non-integer returns an em dash.
 * @returns A dollar amount such as `$1,500`. Amounts from 1 to 49 cents return `under $1`.
 * Side effects: none.
 */
export function wholeDollars(amountCents: number): string {
  if (!Number.isSafeInteger(amountCents)) return "—";
  const negative = amountCents < 0;
  const abs = Math.abs(amountCents);
  if (abs > 0 && abs < 50) return negative ? "-under $1" : "under $1";
  const dollars = Math.floor((abs + 50) / 100);
  const grouped = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}$${grouped}`;
}

/**
 * Formats integer cents with a dollar sign and two fraction digits.
 *
 * @param amountCents - Integer cents. A non-integer returns an em dash.
 * @returns A cost such as `$1,460.96`. Zero is `$0.00`.
 * Side effects: none.
 */
export function centsAsDollars(amountCents: number): string {
  if (!Number.isSafeInteger(amountCents)) return "—";
  const negative = amountCents < 0;
  const abs = Math.abs(amountCents);
  const dollars = Math.trunc(abs / 100);
  const remainder = abs % 100;
  const grouped = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const text = `$${grouped}.${remainder.toString().padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

/**
 * Formats a balance or a room in whole dollars when the cents divide evenly.
 * A remainder keeps the cents so a room such as 11250 cents stays `$112.50`.
 *
 * @param amountCents - Integer cents. A non-integer returns an em dash.
 * @returns `$90,000` or `$112.50`. Amounts from 1 to 49 cents use `wholeDollars`.
 * Side effects: none.
 */
export function shownDollars(amountCents: number): string {
  if (!Number.isSafeInteger(amountCents)) return "—";
  if (amountCents % 100 === 0) return wholeDollars(amountCents);
  if (Math.abs(amountCents) < 50) return wholeDollars(amountCents);
  return centsAsDollars(amountCents);
}

/**
 * Formats a modeled cost. Whole dollars when the amount is a whole dollar.
 * Any cent remainder stays, including amounts under one dollar.
 *
 * @param amountCents - Integer cents. A non-integer returns an em dash.
 * @returns `$0`, `$0.22`, or `$1,460.96`.
 * Side effects: none.
 */
export function costDollars(amountCents: number): string {
  if (!Number.isSafeInteger(amountCents)) return "—";
  if (amountCents % 100 === 0) return wholeDollars(amountCents);
  return centsAsDollars(amountCents);
}

const localId = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/, "Use letters, digits, or hyphens.");

const label = z.string().trim().min(1, "Enter a name.").max(40, "Use a shorter name.");

const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date.");

function money(min: number, minMessage: string) {
  return z
    .number({ invalid_type_error: "Enter a number.", required_error: "Enter a number." })
    .int("Use whole dollars.")
    .min(min, minMessage)
    .max(MAX_CENTS, "Use an amount under $1,000,000,000.");
}

const nonnegative = money(0, "Amounts cannot be negative.");
const positive = money(1, "Enter an amount greater than zero.");

const rate = z
  .number({ invalid_type_error: "Enter a rate.", required_error: "Enter a rate." })
  .finite("Enter a rate from 0% to 100%.")
  .min(0, "Enter a rate from 0% to 100%.")
  .max(1, "Enter a rate from 0% to 100%.");

const ratio = z
  .number({ invalid_type_error: "Enter a percent.", required_error: "Enter a percent." })
  .finite("Enter a loan-to-value from 0% to 100%.")
  .min(0, "Enter a loan-to-value from 0% to 100%.")
  .max(1, "Enter a loan-to-value from 0% to 100%.");

export const HOLDING_TYPES = ["stock", "etf", "crypto", "property", "other"] as const;
export const PAY_FREQUENCIES = ["weekly", "biweekly", "monthly"] as const;

const holdingSchema = z
  .object({
    id: localId,
    type: z.enum(HOLDING_TYPES),
    name: label,
    valueCents: nonnegative,
    costBasisCents: nonnegative,
    holdingPeriod: z.enum(["short", "long", "dated"]),
    purchasedOn: dateText.optional(),
    protect: z.boolean(),
  })
  .strict();

const cardSchema = z
  .object({
    id: localId,
    name: label,
    limitCents: nonnegative,
    balanceCents: nonnegative,
    apr: rate,
    dueDate: dateText,
  })
  .strict();

const paycheckSchema = z
  .object({
    id: localId,
    amountCents: positive,
    frequency: z.enum(PAY_FREQUENCIES),
    nextDate: dateText,
  })
  .strict();

const otherInflowSchema = z
  .object({
    id: localId,
    title: label,
    amountCents: positive,
    expectedOn: dateText,
    confirmed: z.boolean(),
  })
  .strict();

const expenseSchema = z.discriminatedUnion("kind", [
  z
    .object({
      id: localId,
      kind: z.literal("one_time"),
      title: label,
      amountCents: positive,
      dueDate: dateText,
    })
    .strict(),
  z
    .object({
      id: localId,
      kind: z.literal("card_purchase"),
      title: label,
      amountCents: positive,
      payoffBy: dateText,
    })
    .strict(),
  z
    .object({
      id: localId,
      kind: z.literal("recurring"),
      title: label,
      amountCents: positive,
      dueDate: dateText,
      frequency: z.enum(PAY_FREQUENCIES),
    })
    .strict(),
]);

const advancedSchema = z
  .object({
    securitiesApr: rate,
    securitiesLtv: ratio,
    propertyApr: rate,
    propertyLtv: ratio,
    repaymentMonths: z
      .number({ invalid_type_error: "Enter a number of months." })
      .int("Use a whole number of months.")
      .min(1, "Choose a repayment length from 1 to 36 months.")
      .max(36, "Choose a repayment length from 1 to 36 months."),
  })
  .strict();

/**
 * One custom situation. Amounts are cents. Rates and loan-to-value are decimals.
 */
export const customSituationSchema = z
  .object({
    personaName: label,
    checkingCents: nonnegative,
    savingsCents: nonnegative,
    savingsApy: rate,
    cushionCents: nonnegative,
    holdings: z.array(holdingSchema).max(8, "Use at most 8 holdings."),
    cards: z.array(cardSchema).max(4, "Use at most 4 cards."),
    paychecks: z.array(paycheckSchema).max(4, "Use at most 4 paychecks."),
    otherInflows: z.array(otherInflowSchema).max(6, "Use at most 6 other inflows."),
    expenses: z.array(expenseSchema).max(8, "Use at most 8 expenses."),
    advanced: advancedSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const ids = [
      ...value.holdings.map((row) => row.id),
      ...value.cards.map((row) => row.id),
      ...value.paychecks.map((row) => row.id),
      ...value.otherInflows.map((row) => row.id),
      ...value.expenses.map((row) => row.id),
    ];
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["holdings"],
          message: "Two rows share an id. Remove one and add it again.",
        });
        break;
      }
      seen.add(id);
    }
    value.holdings.forEach((holding, index) => {
      if (holding.holdingPeriod === "dated") {
        if (!holding.purchasedOn) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["holdings", index, "purchasedOn"],
            message: "Enter the purchase date.",
          });
        } else {
          checkDate(holding.purchasedOn, ["holdings", index, "purchasedOn"], ctx, "acquired");
        }
      }
    });
    value.cards.forEach((card, index) => {
      if (card.balanceCents > card.limitCents) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cards", index, "balanceCents"],
          message: "The balance cannot be higher than the limit.",
        });
      }
      checkDate(card.dueDate, ["cards", index, "dueDate"], ctx, "due");
    });
    value.paychecks.forEach((paycheck, index) => {
      checkDate(paycheck.nextDate, ["paychecks", index, "nextDate"], ctx, "due");
    });
    value.otherInflows.forEach((inflow, index) => {
      checkDate(inflow.expectedOn, ["otherInflows", index, "expectedOn"], ctx, "due");
    });
    value.expenses.forEach((expense, index) => {
      const due = expense.kind === "card_purchase" ? expense.payoffBy : expense.dueDate;
      const path =
        expense.kind === "card_purchase"
          ? ["expenses", index, "payoffBy"]
          : ["expenses", index, "dueDate"];
      checkDate(due, path, ctx, "due");
    });
  });

/** See `customSituationSchema`. */
export type CustomSituation = z.infer<typeof customSituationSchema>;

/** One holding row. */
export type CustomHolding = CustomSituation["holdings"][number];

/** One expense row. */
export type CustomExpense = CustomSituation["expenses"][number];

/** A field the form can point at. */
export interface FieldIssue {
  path: string;
  message: string;
}

const ADVANCED = {
  securitiesApr: 0.079,
  securitiesLtv: 0.5,
  propertyApr: 0.075,
  propertyLtv: 0.6,
  repaymentMonths: 6,
} as const;

function baseCash(): Pick<
  CustomSituation,
  "personaName" | "checkingCents" | "savingsCents" | "savingsApy" | "cushionCents" | "advanced"
> {
  return {
    personaName: "Judge",
    checkingCents: 850_000,
    savingsCents: 1_400_000,
    savingsApy: 0.041,
    cushionCents: 200_000,
    advanced: { ...ADVANCED },
  };
}

/**
 * The situation shown before anyone edits.
 *
 * @returns A parsed situation. Checking and savings can cover the default bills.
 * Side effects: none.
 */
export function defaultSituation(): CustomSituation {
  const asOf = scenarioAsOf();
  return customSituationSchema.parse({
    ...baseCash(),
    holdings: [
      {
        id: "holding-vti",
        type: "etf",
        name: "VTI",
        valueCents: 2_400_000,
        costBasisCents: 1_900_000,
        holdingPeriod: "long",
        protect: false,
      },
      {
        id: "holding-aapl",
        type: "stock",
        name: "AAPL",
        valueCents: 1_100_000,
        costBasisCents: 640_000,
        holdingPeriod: "short",
        protect: false,
      },
      {
        id: "holding-btc",
        type: "crypto",
        name: "Bitcoin",
        valueCents: 400_000,
        costBasisCents: 350_000,
        holdingPeriod: "long",
        protect: false,
      },
    ],
    cards: [
      {
        id: "card-visa",
        name: "Visa",
        limitCents: 600_000,
        balanceCents: 90_000,
        apr: 0.1999,
        dueDate: addScenarioDays(asOf, CARD_DUE_OFFSET),
      },
    ],
    paychecks: [
      {
        id: "pay-salary",
        amountCents: 320_000,
        frequency: "biweekly",
        nextDate: addScenarioDays(asOf, PAYCHECK_OFFSET),
      },
    ],
    otherInflows: [
      {
        id: "inflow-bonus",
        title: "Expected bonus",
        amountCents: 50_000,
        expectedOn: addScenarioDays(asOf, BONUS_OFFSET),
        confirmed: false,
      },
    ],
    expenses: [
      {
        id: "expense-party",
        kind: "card_purchase",
        title: "Purchase",
        amountCents: 240_000,
        payoffBy: addScenarioDays(asOf, PURCHASE_OFFSET),
      },
      {
        id: "expense-rent",
        kind: "recurring",
        title: "Rent",
        amountCents: 190_000,
        dueDate: addScenarioDays(asOf, RENT_OFFSET),
        frequency: "monthly",
      },
    ],
  });
}

/**
 * Fills a named preset. The engine still computes the plan.
 *
 * @param id - `small` is a $25 purchase. `impossible` is a $10,000,000 bill on a $1,000 balance sheet. `tuition` is a $40,000 bill.
 * @returns A parsed situation.
 * Side effects: none.
 */
export function presetSituation(id: "small" | "impossible" | "tuition"): CustomSituation {
  const asOf = scenarioAsOf();
  if (id === "small") {
    const base = defaultSituation();
    return customSituationSchema.parse({
      ...base,
      cards: base.cards.map((card) => ({ ...card, balanceCents: 0 })),
      otherInflows: [],
      expenses: [
        {
          id: "expense-small",
          kind: "one_time",
          title: "Small purchase",
          amountCents: 2_500,
          dueDate: asOf,
        },
      ],
    });
  }
  if (id === "impossible") {
    return customSituationSchema.parse({
      personaName: "Judge",
      checkingCents: 40_000,
      savingsCents: 30_000,
      savingsApy: 0.041,
      cushionCents: 0,
      holdings: [
        {
          id: "holding-tiny",
          type: "stock",
          name: "Tiny lot",
          valueCents: 30_000,
          costBasisCents: 30_000,
          holdingPeriod: "long",
          protect: false,
        },
      ],
      cards: [],
      paychecks: [],
      otherInflows: [],
      expenses: [
        {
          id: "expense-impossible",
          kind: "one_time",
          title: "Impossible bill",
          amountCents: 1_000_000_000,
          dueDate: addScenarioDays(asOf, PURCHASE_OFFSET),
        },
      ],
      advanced: { ...ADVANCED },
    });
  }
  return customSituationSchema.parse({
    personaName: "Judge",
    checkingCents: 150_000,
    savingsCents: 200_000,
    savingsApy: 0.041,
    cushionCents: 100_000,
    holdings: [
      {
        id: "holding-equity",
        type: "stock",
        name: "Broad stock",
        valueCents: 16_000_000,
        costBasisCents: 3_000_000,
        holdingPeriod: "long",
        protect: false,
      },
      {
        id: "holding-fund",
        type: "etf",
        name: "Index fund",
        valueCents: 2_000_000,
        costBasisCents: 200_000,
        holdingPeriod: "long",
        protect: false,
      },
    ],
    cards: [],
    paychecks: [
      {
        id: "pay-tuition",
        amountCents: 400_000,
        frequency: "monthly",
        nextDate: addScenarioDays(asOf, TUITION_PAY_OFFSET),
      },
    ],
    otherInflows: [],
    expenses: [
      {
        id: "expense-tuition",
        kind: "one_time",
        title: "International tuition",
        amountCents: 4_000_000,
        dueDate: addScenarioDays(asOf, TUITION_DUE_OFFSET),
      },
    ],
    advanced: { ...ADVANCED },
  });
}

/**
 * Collects friendly field errors.
 *
 * @param input - Unknown JSON or a form object.
 * @returns An empty list when the situation matches the schema.
 * Side effects: none.
 */
export function situationIssues(input: unknown): FieldIssue[] {
  const parsed = customSituationSchema.safeParse(input);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
}

/**
 * @param issues - Issues from `situationIssues`.
 * @param path - A field path such as `expenses.0.amountCents`.
 * @returns The first message for that field, or undefined.
 * Side effects: none.
 */
export function issueFor(issues: readonly FieldIssue[], path: string): string | undefined {
  return issues.find((issue) => issue.path === path)?.message;
}

const flowSchema = z
  .object({
    id: z.string().min(1).max(80),
    label: z.string().min(1).max(80),
    amountCents: z.number().int(),
    kind: z.enum(["cash", "sale", "borrow", "income"]),
    date: z.string().min(1).max(40),
    note: z.string().min(1).max(80),
  })
  .strict();

const timelineSchema = z
  .object({
    id: z.string().min(1).max(80),
    date: z.string().min(1).max(40),
    label: z.string().min(1).max(80),
    amountCents: z.number().int(),
    note: z.string().min(1).max(80),
  })
  .strict();

/**
 * What the results panel is allowed to show.
 * Dollars are formatted from the cent fields. The main view does not render raw engine codes.
 */
export const customViewSchema = z
  .object({
    requestId: z.string().min(1).max(120),
    personaName: z.string().min(1).max(40),
    asOfLabel: z.string().min(1).max(40),
    idle: z.boolean(),
    feasible: z.boolean(),
    conditional: z.boolean(),
    headline: z.string().min(1).max(240),
    recommendation: z.string().min(1).max(400),
    purchaseCents: z.number().int(),
    /** Name of the bill the diagram points at. This is not the plan's total cost. */
    targetLabel: z.string().min(1).max(80),
    /** Cents the diagram points at. For a feasible plan this is the bill, not the total cost. */
    targetCents: z.number().int(),
    dueLines: z
      .array(
        z
          .object({
            label: z.string().min(1).max(80),
            cents: z.number().int(),
            /** Bill due date, such as `Due December 16, 2026`. This is not the settlement date. */
            dueOn: z.string().min(1).max(80),
          })
          .strict(),
      )
      .max(8),
    netWorthCents: z.number().int(),
    shortfallCents: z.number().int().nullable(),
    addedCosts: z
      .array(
        z
          .object({
            label: z.string().min(1).max(40),
            cents: z.number().int(),
            /** Formula and timing for a cost whose cents need a day count, such as forgone yield. */
            note: z.string().min(1).max(500).optional(),
          })
          .strict(),
      )
      .max(8),
    addedCents: z.number().int().nullable(),
    totalCents: z.number().int().nullable(),
    flows: z.array(flowSchema).max(8),
    timeline: z.array(timelineSchema).max(24),
    alternatives: z
      .array(
        z
          .object({
            title: z.string().min(1).max(80),
            reason: z.string().min(1).max(200),
          })
          .strict(),
      )
      .max(4),
    stressActive: z.boolean(),
    stressNote: z.string().min(1).max(500).nullable(),
    /** Loan math for a plan that borrows. Null when the winner does not draw a line. */
    calculation: z
      .object({
        months: z.number().int().min(1).max(36),
        days: z.number().int().min(1).max(2000),
        method: z.literal("simple"),
        term: z.string().min(1).max(240),
        methodNote: z.string().min(1).max(240),
        draws: z
          .array(
            z
              .object({
                label: z.string().min(1).max(80),
                principalCents: z.number().int().positive(),
                /** Decimal APR. `0.079` is 7.9%. */
                apr: z.number().min(0).max(1),
                days: z.number().int().min(1).max(2000),
                interestCents: z.number().int().nonnegative(),
                formula: z.string().min(1).max(200),
              })
              .strict(),
          )
          .min(1)
          .max(4),
        interestCents: z.number().int().nonnegative(),
        repayment: z.string().min(1).max(400),
        /** Which calendar date the interest day count does, or does not, start on. */
        windowNote: z.string().min(1).max(400),
      })
      .strict()
      .nullable(),
    /**
     * Before and after the 25% drop. Null when the drop is off.
     * Investment cents are stock, ETF, and crypto marks. Borrowing cents are
     * collateral room, or null when no line is modeled.
     */
    shock: z
      .object({
        investmentsBeforeCents: z.number().int().nonnegative(),
        investmentsAfterCents: z.number().int().nonnegative(),
        borrowingBeforeCents: z.number().int().nonnegative().nullable(),
        borrowingAfterCents: z.number().int().nonnegative().nullable(),
        planChanged: z.boolean(),
        /** One line for the footer. States the investment before and after. */
        investmentLine: z.string().min(1).max(160),
        /** Why the plan did or did not change, plus the before and after figures. */
        note: z.string().min(1).max(500),
      })
      .strict()
      .nullable(),
    usesSale: z.boolean(),
    usesBorrowing: z.boolean(),
    /** Short name of the recommended mix. Rejected alternatives must not reuse it. */
    mixLabel: z.string().min(1).max(80),
    disclaimer: z.string().min(1).max(160),
    developer: z
      .object({
        status: z.string().min(1).max(40),
        planId: z.string().min(1).max(120),
        facts: z.array(z.string().min(1).max(500)).max(40),
      })
      .strict(),
  })
  .strict();

/** See `customViewSchema`. */
export type CustomView = z.infer<typeof customViewSchema>;

/** localStorage key for the last situation a browser planned. */
export const CUSTOM_SITUATION_STORAGE_KEY = "liquidity.customSituation";

/**
 * Encodes a situation so it can live in a query string.
 *
 * @param situation - A parsed situation.
 * @returns Base64url JSON. It contains no secrets.
 * Side effects: none.
 */
export function encodeSituation(situation: CustomSituation): string {
  const bytes = new TextEncoder().encode(JSON.stringify(situation));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/**
 * Reads a situation from a query value.
 *
 * @param encoded - Base64url JSON from `encodeSituation`.
 * @returns The situation, or null when the text is empty, corrupt, or invalid.
 * Side effects: none.
 */
export function decodeSituation(encoded: string | undefined): CustomSituation | null {
  if (!encoded) return null;
  try {
    const padded = encoded.replaceAll("-", "+").replaceAll("_", "/");
    const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
    const binary = atob(padded + pad);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const json: unknown = JSON.parse(new TextDecoder().decode(bytes));
    const parsed = customSituationSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function isRealDate(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day
  );
}

function checkDate(
  iso: string,
  path: (string | number)[],
  ctx: z.RefinementCtx,
  kind: "due" | "acquired",
): void {
  if (!isRealDate(iso)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path,
      message: "Use a real calendar date.",
    });
    return;
  }
  const asOf = scenarioAsOf();
  if (kind === "acquired") {
    if (iso > asOf) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path,
        message: `A purchase date has to be on or before ${formatScenarioDate(asOf)}.`,
      });
    } else if (iso < "1990-01-01") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path,
        message: "Use a purchase date after January 1, 1990.",
      });
    }
    return;
  }
  const horizonEnd = scenarioHorizonEnd(asOf);
  if (iso < asOf) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path,
      message: `That date is before ${formatScenarioDate(asOf)}.`,
    });
  } else if (iso > horizonEnd) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path,
      message: `That date is past the 180-day window ending ${formatScenarioDate(horizonEnd)}.`,
    });
  }
}
