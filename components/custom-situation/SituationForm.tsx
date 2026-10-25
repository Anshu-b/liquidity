/**
 * @module
 * Inputs for the custom sandbox. Presets replace these fields.
 * They do not invent a plan.
 */
"use client";

import { Button } from "@/components/ui";
import {
  addScenarioDays,
  issueFor,
  scenarioAsOf,
  type CustomExpense,
  type CustomHolding,
  type CustomSituation,
  type FieldIssue,
} from "@/lib/custom/situation";

const inputClass =
  "mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink";

/**
 * The left-hand editor.
 *
 * @param props.situation - Current inputs. Amounts are cents.
 * @param props.issues - Friendly field errors.
 * @param props.onChange - Replaces the situation. The parent reruns the engine.
 * @param props.onPreset - Fills a named preset.
 * @param props.onReset - Restores the default situation.
 * @returns The scrolling form.
 * Side effects: none beyond the callbacks.
 */
export function SituationForm({
  situation,
  issues,
  onChange,
  onPreset,
  onReset,
}: {
  situation: CustomSituation;
  issues: readonly FieldIssue[];
  onChange: (next: CustomSituation) => void;
  onPreset: (id: "small" | "impossible" | "tuition") => void;
  onReset: () => void;
}) {
  return (
    <form
      data-testid="custom-inputs"
      className="min-h-0 overflow-y-auto border-r border-line px-4 py-3"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" data-testid="reset-defaults" onClick={onReset}>
          Reset to defaults
        </Button>
        <Button
          type="button"
          variant="secondary"
          data-testid="preset-small"
          onClick={() => onPreset("small")}
        >
          Small purchase $25
        </Button>
        <Button
          type="button"
          variant="secondary"
          data-testid="preset-impossible"
          onClick={() => onPreset("impossible")}
        >
          Impossible $10M
        </Button>
        <Button
          type="button"
          variant="secondary"
          data-testid="preset-tuition"
          onClick={() => onPreset("tuition")}
        >
          Tuition-sized
        </Button>
      </div>
      <label className="mt-4 block text-sm font-medium">
        Persona name
        <input
          className={inputClass}
          value={situation.personaName}
          aria-invalid={issueFor(issues, "personaName") ? true : undefined}
          onChange={(event) => onChange({ ...situation, personaName: event.target.value })}
        />
      </label>
      <FieldError message={issueFor(issues, "personaName")} />

      <details open className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Cash</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <DollarField
            label="Checking"
            cents={situation.checkingCents}
            path="checkingCents"
            issues={issues}
            onCents={(checkingCents) => onChange({ ...situation, checkingCents })}
          />
          <DollarField
            label="Savings"
            cents={situation.savingsCents}
            path="savingsCents"
            issues={issues}
            onCents={(savingsCents) => onChange({ ...situation, savingsCents })}
          />
          <PercentField
            label="Savings APY"
            rate={situation.savingsApy}
            path="savingsApy"
            issues={issues}
            onRate={(savingsApy) => onChange({ ...situation, savingsApy })}
          />
          <DollarField
            label="Cash cushion"
            cents={situation.cushionCents}
            path="cushionCents"
            issues={issues}
            onCents={(cushionCents) => onChange({ ...situation, cushionCents })}
          />
        </div>
      </details>

      <details open className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Investments</summary>
        <div className="mt-3 space-y-3">
          {situation.holdings.map((holding, index) => (
            <HoldingRow
              key={holding.id}
              holding={holding}
              index={index}
              issues={issues}
              onChange={(next) =>
                onChange({
                  ...situation,
                  holdings: situation.holdings.map((row) => (row.id === holding.id ? next : row)),
                })
              }
              onRemove={() =>
                onChange({
                  ...situation,
                  holdings: situation.holdings.filter((row) => row.id !== holding.id),
                })
              }
            />
          ))}
          <Button
            type="button"
            variant="secondary"
            data-testid="add-holding"
            onClick={() =>
              onChange({
                ...situation,
                holdings: [
                  ...situation.holdings,
                  blankHolding(situation.holdings.map((row) => row.id)),
                ],
              })
            }
          >
            Add holding
          </Button>
        </div>
      </details>

      <details open className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Credit</summary>
        <div className="mt-3 space-y-3">
          {situation.cards.map((card, index) => (
            <div key={card.id} className="rounded-2xl border border-line p-3">
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="Card"
                  value={card.name}
                  path={`cards.${index}.name`}
                  issues={issues}
                  onValue={(name) => replaceCard(situation, onChange, card.id, { name })}
                />
                <DollarField
                  label="Limit"
                  cents={card.limitCents}
                  path={`cards.${index}.limitCents`}
                  issues={issues}
                  onCents={(limitCents) =>
                    replaceCard(situation, onChange, card.id, { limitCents })
                  }
                />
                <DollarField
                  label="Balance"
                  cents={card.balanceCents}
                  path={`cards.${index}.balanceCents`}
                  issues={issues}
                  onCents={(balanceCents) =>
                    replaceCard(situation, onChange, card.id, { balanceCents })
                  }
                />
                <PercentField
                  label="APR"
                  rate={card.apr}
                  path={`cards.${index}.apr`}
                  issues={issues}
                  onRate={(apr) => replaceCard(situation, onChange, card.id, { apr })}
                />
                <DateField
                  label="Statement due"
                  value={card.dueDate}
                  path={`cards.${index}.dueDate`}
                  issues={issues}
                  onValue={(dueDate) => replaceCard(situation, onChange, card.id, { dueDate })}
                />
              </div>
              <button
                type="button"
                className="mt-2 text-sm text-muted"
                onClick={() =>
                  onChange({
                    ...situation,
                    cards: situation.cards.filter((row) => row.id !== card.id),
                  })
                }
              >
                Remove card
              </button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              onChange({
                ...situation,
                cards: [
                  ...situation.cards,
                  {
                    id: nextId(
                      "card",
                      situation.cards.map((row) => row.id),
                    ),
                    name: "Card",
                    limitCents: 500_000,
                    balanceCents: 0,
                    apr: 0.1999,
                    dueDate: addScenarioDays(scenarioAsOf(), 25),
                  },
                ],
              })
            }
          >
            Add card
          </Button>
        </div>
      </details>

      <details open className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Income</summary>
        <div className="mt-3 space-y-3">
          {situation.paychecks.map((paycheck, index) => (
            <div key={paycheck.id} className="grid grid-cols-2 gap-3">
              <DollarField
                label="Paycheck"
                cents={paycheck.amountCents}
                path={`paychecks.${index}.amountCents`}
                issues={issues}
                onCents={(amountCents) =>
                  onChange({
                    ...situation,
                    paychecks: situation.paychecks.map((row) =>
                      row.id === paycheck.id ? { ...row, amountCents } : row,
                    ),
                  })
                }
              />
              <label className="block text-sm font-medium">
                Frequency
                <select
                  className={inputClass}
                  value={paycheck.frequency}
                  onChange={(event) =>
                    onChange({
                      ...situation,
                      paychecks: situation.paychecks.map((row) =>
                        row.id === paycheck.id
                          ? { ...row, frequency: event.target.value as typeof row.frequency }
                          : row,
                      ),
                    })
                  }
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every two weeks</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              <DateField
                label="Next date"
                value={paycheck.nextDate}
                path={`paychecks.${index}.nextDate`}
                issues={issues}
                onValue={(nextDate) =>
                  onChange({
                    ...situation,
                    paychecks: situation.paychecks.map((row) =>
                      row.id === paycheck.id ? { ...row, nextDate } : row,
                    ),
                  })
                }
              />
              <button
                type="button"
                className="self-end text-sm text-muted"
                onClick={() =>
                  onChange({
                    ...situation,
                    paychecks: situation.paychecks.filter((row) => row.id !== paycheck.id),
                  })
                }
              >
                Remove paycheck
              </button>
            </div>
          ))}
          {situation.otherInflows.map((inflow, index) => (
            <div key={inflow.id} className="grid grid-cols-2 gap-3">
              <TextField
                label="Other inflow"
                value={inflow.title}
                path={`otherInflows.${index}.title`}
                issues={issues}
                onValue={(title) =>
                  onChange({
                    ...situation,
                    otherInflows: situation.otherInflows.map((row) =>
                      row.id === inflow.id ? { ...row, title } : row,
                    ),
                  })
                }
              />
              <DollarField
                label="Amount"
                cents={inflow.amountCents}
                path={`otherInflows.${index}.amountCents`}
                issues={issues}
                onCents={(amountCents) =>
                  onChange({
                    ...situation,
                    otherInflows: situation.otherInflows.map((row) =>
                      row.id === inflow.id ? { ...row, amountCents } : row,
                    ),
                  })
                }
              />
              <DateField
                label="Expected"
                value={inflow.expectedOn}
                path={`otherInflows.${index}.expectedOn`}
                issues={issues}
                onValue={(expectedOn) =>
                  onChange({
                    ...situation,
                    otherInflows: situation.otherInflows.map((row) =>
                      row.id === inflow.id ? { ...row, expectedOn } : row,
                    ),
                  })
                }
              />
              <label className="flex items-center gap-2 self-end text-sm">
                <input
                  type="checkbox"
                  checked={inflow.confirmed}
                  onChange={(event) =>
                    onChange({
                      ...situation,
                      otherInflows: situation.otherInflows.map((row) =>
                        row.id === inflow.id ? { ...row, confirmed: event.target.checked } : row,
                      ),
                    })
                  }
                />
                Confirmed
              </label>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                onChange({
                  ...situation,
                  paychecks: [
                    ...situation.paychecks,
                    {
                      id: nextId(
                        "pay",
                        situation.paychecks.map((row) => row.id),
                      ),
                      amountCents: 300_000,
                      frequency: "biweekly",
                      nextDate: addScenarioDays(scenarioAsOf(), 13),
                    },
                  ],
                })
              }
            >
              Add paycheck
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                onChange({
                  ...situation,
                  otherInflows: [
                    ...situation.otherInflows,
                    {
                      id: nextId(
                        "inflow",
                        situation.otherInflows.map((row) => row.id),
                      ),
                      title: "Other income",
                      amountCents: 50_000,
                      expectedOn: addScenarioDays(scenarioAsOf(), 32),
                      confirmed: false,
                    },
                  ],
                })
              }
            >
              Add other inflow
            </Button>
          </div>
        </div>
      </details>

      <details open className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Expenses</summary>
        <div className="mt-3 space-y-3">
          {situation.expenses.map((expense, index) => (
            <ExpenseRow
              key={expense.id}
              expense={expense}
              index={index}
              issues={issues}
              onChange={(next) =>
                onChange({
                  ...situation,
                  expenses: situation.expenses.map((row) => (row.id === expense.id ? next : row)),
                })
              }
              onRemove={() =>
                onChange({
                  ...situation,
                  expenses: situation.expenses.filter((row) => row.id !== expense.id),
                })
              }
            />
          ))}
          <Button
            type="button"
            variant="secondary"
            data-testid="add-expense"
            onClick={() =>
              onChange({
                ...situation,
                expenses: [
                  ...situation.expenses,
                  {
                    id: nextId(
                      "expense",
                      situation.expenses.map((row) => row.id),
                    ),
                    kind: "one_time",
                    title: "Bill",
                    amountCents: 100_000,
                    dueDate: addScenarioDays(scenarioAsOf(), 27),
                  },
                ],
              })
            }
          >
            Add expense
          </Button>
        </div>
      </details>

      <details className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">
          Advanced · investments {(situation.advanced.securitiesLtv * 100).toFixed(0)}% at{" "}
          {(situation.advanced.securitiesApr * 100).toFixed(2)}%, property{" "}
          {(situation.advanced.propertyLtv * 100).toFixed(0)}% at{" "}
          {(situation.advanced.propertyApr * 100).toFixed(2)}%
        </summary>
        <p className="mt-2 text-sm text-muted">
          Borrowing is sized from eligible holdings. A 25% collateral stress still applies. These
          lines are modeled, not approved loans.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <PercentField
            label="Securities rate"
            rate={situation.advanced.securitiesApr}
            path="advanced.securitiesApr"
            issues={issues}
            onRate={(securitiesApr) =>
              onChange({ ...situation, advanced: { ...situation.advanced, securitiesApr } })
            }
          />
          <PercentField
            label="Securities loan-to-value"
            rate={situation.advanced.securitiesLtv}
            path="advanced.securitiesLtv"
            issues={issues}
            onRate={(securitiesLtv) =>
              onChange({ ...situation, advanced: { ...situation.advanced, securitiesLtv } })
            }
          />
          <PercentField
            label="Property rate"
            rate={situation.advanced.propertyApr}
            path="advanced.propertyApr"
            issues={issues}
            onRate={(propertyApr) =>
              onChange({ ...situation, advanced: { ...situation.advanced, propertyApr } })
            }
          />
          <PercentField
            label="Property loan-to-value"
            rate={situation.advanced.propertyLtv}
            path="advanced.propertyLtv"
            issues={issues}
            onRate={(propertyLtv) =>
              onChange({ ...situation, advanced: { ...situation.advanced, propertyLtv } })
            }
          />
          <label className="block text-sm font-medium">
            Repayment months
            <input
              className={inputClass}
              inputMode="numeric"
              value={String(situation.advanced.repaymentMonths)}
              aria-invalid={issueFor(issues, "advanced.repaymentMonths") ? true : undefined}
              onChange={(event) => {
                if (!/^\d+$/.test(event.target.value)) return;
                onChange({
                  ...situation,
                  advanced: {
                    ...situation.advanced,
                    repaymentMonths: Number(event.target.value),
                  },
                });
              }}
            />
          </label>
          <FieldError message={issueFor(issues, "advanced.repaymentMonths")} />
        </div>
      </details>
    </form>
  );
}

function HoldingRow({
  holding,
  index,
  issues,
  onChange,
  onRemove,
}: {
  holding: CustomHolding;
  index: number;
  issues: readonly FieldIssue[];
  onChange: (next: CustomHolding) => void;
  onRemove: () => void;
}) {
  return (
    <div className="rounded-2xl border border-line p-3" data-testid="holding-row">
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Name"
          value={holding.name}
          path={`holdings.${index}.name`}
          issues={issues}
          onValue={(name) => onChange({ ...holding, name })}
        />
        <label className="block text-sm font-medium">
          Type
          <select
            className={inputClass}
            value={holding.type}
            onChange={(event) =>
              onChange({ ...holding, type: event.target.value as CustomHolding["type"] })
            }
          >
            <option value="stock">Stock</option>
            <option value="etf">ETF</option>
            <option value="crypto">Crypto</option>
            <option value="property">Property</option>
            <option value="other">Other</option>
          </select>
        </label>
        <DollarField
          label="Value"
          cents={holding.valueCents}
          path={`holdings.${index}.valueCents`}
          issues={issues}
          onCents={(valueCents) => onChange({ ...holding, valueCents })}
        />
        <DollarField
          label="Cost basis"
          cents={holding.costBasisCents}
          path={`holdings.${index}.costBasisCents`}
          issues={issues}
          onCents={(costBasisCents) => onChange({ ...holding, costBasisCents })}
        />
        <label className="block text-sm font-medium">
          Holding period
          <select
            className={inputClass}
            value={holding.holdingPeriod}
            onChange={(event) => {
              const holdingPeriod = event.target.value as CustomHolding["holdingPeriod"];
              if (holdingPeriod === "dated") {
                onChange({
                  ...holding,
                  holdingPeriod,
                  purchasedOn: holding.purchasedOn ?? "2020-06-01",
                });
                return;
              }
              onChange({ ...holding, holdingPeriod, purchasedOn: undefined });
            }}
          >
            <option value="short">Short-term</option>
            <option value="long">Long-term</option>
            <option value="dated">Purchase date</option>
          </select>
        </label>
        {holding.holdingPeriod === "dated" ? (
          <DateField
            label="Purchased"
            value={holding.purchasedOn ?? scenarioAsOf()}
            path={`holdings.${index}.purchasedOn`}
            issues={issues}
            onValue={(purchasedOn) => onChange({ ...holding, purchasedOn })}
          />
        ) : (
          <label className="flex items-center gap-2 self-end text-sm">
            <input
              type="checkbox"
              checked={holding.protect}
              onChange={(event) => onChange({ ...holding, protect: event.target.checked })}
            />
            Protect: never sell
          </label>
        )}
      </div>
      {holding.holdingPeriod === "dated" ? (
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={holding.protect}
            onChange={(event) => onChange({ ...holding, protect: event.target.checked })}
          />
          Protect: never sell
        </label>
      ) : null}
      <button
        type="button"
        className="mt-2 text-sm text-muted"
        data-testid="remove-holding"
        onClick={onRemove}
      >
        Remove {holding.name}
      </button>
    </div>
  );
}

function ExpenseRow({
  expense,
  index,
  issues,
  onChange,
  onRemove,
}: {
  expense: CustomExpense;
  index: number;
  issues: readonly FieldIssue[];
  onChange: (next: CustomExpense) => void;
  onRemove: () => void;
}) {
  const due = expense.kind === "card_purchase" ? expense.payoffBy : expense.dueDate;
  const duePath =
    expense.kind === "card_purchase" ? `expenses.${index}.payoffBy` : `expenses.${index}.dueDate`;
  return (
    <div className="rounded-2xl border border-line p-3">
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Name"
          value={expense.title}
          path={`expenses.${index}.title`}
          issues={issues}
          onValue={(title) => onChange({ ...expense, title })}
        />
        <label className="block text-sm font-medium">
          Kind
          <select
            className={inputClass}
            value={expense.kind}
            onChange={(event) =>
              onChange(retarget(expense, event.target.value as CustomExpense["kind"]))
            }
          >
            <option value="one_time">One-time bill</option>
            <option value="card_purchase">Card purchase</option>
            <option value="recurring">Recurring bill</option>
          </select>
        </label>
        <DollarField
          label="Amount"
          cents={expense.amountCents}
          path={`expenses.${index}.amountCents`}
          issues={issues}
          onCents={(amountCents) => onChange({ ...expense, amountCents })}
        />
        <DateField
          label={expense.kind === "card_purchase" ? "Pay off by" : "Due"}
          value={due}
          path={duePath}
          issues={issues}
          onValue={(next) => {
            if (expense.kind === "card_purchase") onChange({ ...expense, payoffBy: next });
            else onChange({ ...expense, dueDate: next });
          }}
        />
        {expense.kind === "recurring" ? (
          <label className="block text-sm font-medium">
            Frequency
            <select
              className={inputClass}
              value={expense.frequency}
              onChange={(event) =>
                onChange({ ...expense, frequency: event.target.value as typeof expense.frequency })
              }
            >
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every two weeks</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
        ) : null}
      </div>
      <button type="button" className="mt-2 text-sm text-muted" onClick={onRemove}>
        Remove expense
      </button>
    </div>
  );
}

function DollarField({
  label,
  cents,
  path,
  issues,
  onCents,
}: {
  label: string;
  cents: number;
  path: string;
  issues: readonly FieldIssue[];
  onCents: (cents: number) => void;
}) {
  const message = issueFor(issues, path);
  return (
    <label className="block text-sm font-medium">
      {label}
      <span className="relative mt-1 block">
        <span
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-ink"
          data-testid="dollar-prefix"
          aria-hidden="true"
        >
          $
        </span>
        <input
          className="w-full rounded-xl border border-line bg-surface py-2 pr-3 pl-7 text-sm text-ink"
          inputMode="numeric"
          aria-invalid={message ? true : undefined}
          value={String(Math.trunc(cents / 100))}
          onChange={(event) => {
            const next = dollarsToCents(event.target.value);
            if (next !== null) onCents(next);
          }}
        />
      </span>
      <FieldError message={message} />
    </label>
  );
}

function PercentField({
  label,
  rate,
  path,
  issues,
  onRate,
}: {
  label: string;
  rate: number;
  path: string;
  issues: readonly FieldIssue[];
  onRate: (rate: number) => void;
}) {
  const message = issueFor(issues, path);
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        className={inputClass}
        inputMode="decimal"
        aria-invalid={message ? true : undefined}
        value={trimPercent(rate)}
        onChange={(event) => {
          const next = rateFromPercent(event.target.value);
          if (next !== null) onRate(next);
        }}
      />
      <FieldError message={message} />
    </label>
  );
}

function TextField({
  label,
  value,
  path,
  issues,
  onValue,
}: {
  label: string;
  value: string;
  path: string;
  issues: readonly FieldIssue[];
  onValue: (value: string) => void;
}) {
  const message = issueFor(issues, path);
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        className={inputClass}
        value={value}
        aria-invalid={message ? true : undefined}
        onChange={(event) => onValue(event.target.value)}
      />
      <FieldError message={message} />
    </label>
  );
}

function DateField({
  label,
  value,
  path,
  issues,
  onValue,
}: {
  label: string;
  value: string;
  path: string;
  issues: readonly FieldIssue[];
  onValue: (value: string) => void;
}) {
  const message = issueFor(issues, path);
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        type="date"
        className={inputClass}
        value={value}
        aria-invalid={message ? true : undefined}
        onChange={(event) => onValue(event.target.value)}
      />
      <FieldError message={message} />
    </label>
  );
}

function FieldError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <span className="mt-1 block text-sm text-error" role="alert">
      {message}
    </span>
  );
}

function replaceCard(
  situation: CustomSituation,
  onChange: (next: CustomSituation) => void,
  id: string,
  patch: Partial<CustomSituation["cards"][number]>,
) {
  onChange({
    ...situation,
    cards: situation.cards.map((row) => (row.id === id ? { ...row, ...patch } : row)),
  });
}

function retarget(expense: CustomExpense, kind: CustomExpense["kind"]): CustomExpense {
  const due = expense.kind === "card_purchase" ? expense.payoffBy : expense.dueDate;
  if (kind === "card_purchase") {
    return {
      id: expense.id,
      kind,
      title: expense.title,
      amountCents: expense.amountCents,
      payoffBy: due,
    };
  }
  if (kind === "recurring") {
    return {
      id: expense.id,
      kind,
      title: expense.title,
      amountCents: expense.amountCents,
      dueDate: due,
      frequency: "monthly",
    };
  }
  return {
    id: expense.id,
    kind,
    title: expense.title,
    amountCents: expense.amountCents,
    dueDate: due,
  };
}

function blankHolding(ids: readonly string[]): CustomHolding {
  return {
    id: nextId("holding", ids),
    type: "stock",
    name: "New holding",
    valueCents: 100_000,
    costBasisCents: 100_000,
    holdingPeriod: "long",
    protect: false,
  };
}

function nextId(prefix: string, ids: readonly string[]): string {
  let n = ids.length + 1;
  while (ids.includes(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

function dollarsToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return 0;
  if (!/^-?\d+$/.test(trimmed)) return null;
  const dollars = Number(trimmed);
  if (!Number.isSafeInteger(dollars)) return null;
  const cents = dollars * 100;
  return Number.isSafeInteger(cents) ? cents : null;
}

function rateFromPercent(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{0,2})?$/.test(trimmed)) return null;
  const percent = Number(trimmed);
  if (!Number.isFinite(percent)) return null;
  return Math.round(percent * 100) / 10_000;
}

function trimPercent(rate: number): string {
  const percent = rate * 100;
  if (Number.isInteger(percent)) return String(percent);
  return percent.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
