import { describe, expect, it } from "vitest";
import { cents, isoDate } from "@/lib/contracts";
import { alexPersona, invalidIngestionFixture } from "@/lib/demo";
import { personaSeedSchema } from "@/lib/demo/schema";
import { FinanceError, optimizeFunding } from "@/lib/finance";
import { toOptimizeInput } from "./support";

describe("ingestion guards", () => {
  it("rejects the committed invalid fixture before it becomes a persona", () => {
    expect(personaSeedSchema.safeParse(invalidIngestionFixture).success).toBe(false);
  });

  it("stops before a forecast when the ledger itself is inconsistent", () => {
    const base = toOptimizeInput(alexPersona);
    const transfer = {
      id: "dup-transfer",
      personaId: "alex",
      bookedOn: isoDate("2026-10-30"),
      eventPriority: 1,
      description: "Balanced transfer",
      kind: "transfer" as const,
      legs: [
        { id: "dup-a", accountId: "alex-checking", amountCents: cents(-100), memo: "Out" },
        { id: "dup-b", accountId: "alex-savings", amountCents: cents(100), memo: "In" },
      ],
      observation: alexPersona.accounts[0]!.observation,
    };
    expect(() => optimizeFunding({ ...base, transactions: [transfer, { ...transfer }] })).toThrow(
      FinanceError,
    );
    expect(() => optimizeFunding({ ...base, transactions: [transfer, { ...transfer }] })).toThrow(
      /duplicate_transaction|duplicated/,
    );
    const unbalanced = {
      ...transfer,
      id: "unbalanced-transfer",
      legs: [
        { id: "bad-a", accountId: "alex-checking", amountCents: cents(100), memo: "Out" },
        { id: "bad-b", accountId: "alex-savings", amountCents: cents(-40), memo: "In" },
      ],
    };

    const fractional = {
      ...transfer,
      id: "fractional-transfer",
      legs: [
        { id: "frac-a", accountId: "alex-checking", amountCents: 10.5 as never, memo: "Out" },
        { id: "frac-b", accountId: "alex-savings", amountCents: -10.5 as never, memo: "In" },
      ],
    };
    expect(() => optimizeFunding({ ...base, transactions: [fractional] })).toThrow(
      /integer number of cents/,
    );

    expect(() => optimizeFunding({ ...base, transactions: [unbalanced] })).toThrow(
      /unbalanced|sum to/,
    );
  });
});
