/**
 * @module
 * Direct controls for the Jeronimo story.
 * Each change asks the analysis route again. This file does not price the change.
 */
"use client";

import { plainDollars, type TwistInput } from "@/components/jeronimo/state/model";

/**
 * NVDA lock, paycheck date, purchase size, market shock, and reserve floor.
 *
 * @param props - Current inputs and a setter. `debounceMs` is 0 for immediate calls.
 * @returns The controls. Amounts display integer cents as dollars.
 * Side effects: none beyond the setter.
 */
export function TwistControls({
  twist,
  onChange,
}: {
  twist: TwistInput;
  onChange: (patch: Partial<TwistInput>, debounceMs: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 xl:grid-cols-5">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3 py-1">
        <div>
          <p className="text-sm font-medium text-ink">Protect NVIDIA</p>
          <p className="text-xs text-muted">
            {twist.protectNvda ? "Locked out of a sale" : "This stress test can sell it"}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={twist.protectNvda}
          data-testid="nvda-protect"
          onClick={() => onChange({ protectNvda: !twist.protectNvda }, 0)}
          className={`relative h-7 w-12 rounded-full ${twist.protectNvda ? "bg-forest" : "bg-line"}`}
        >
          <span className="sr-only">{twist.protectNvda ? "NVIDIA locked" : "NVIDIA sellable"}</span>
          <span
            aria-hidden="true"
            className={`absolute top-0.5 h-6 w-6 rounded-full bg-surface ${twist.protectNvda ? "left-5" : "left-0.5"}`}
          />
        </button>
      </div>
      <label className="rounded-2xl border border-line bg-surface px-3 py-1 text-sm">
        <span className="block text-xs text-muted">Paycheck date</span>
        <input
          data-testid="paycheck-date"
          type="date"
          value={twist.paycheckDate}
          onChange={(event) => onChange({ paycheckDate: event.target.value }, 0)}
          className="mt-1 w-full bg-transparent text-ink"
        />
      </label>
      <label className="rounded-2xl border border-line bg-surface px-3 py-1 text-sm">
        <span className="flex items-center justify-between text-xs text-muted">
          Purchase
          <span className="font-mono text-ink">{plainDollars(twist.purchaseAmountCents)}</span>
        </span>
        <input
          data-testid="purchase-amount"
          aria-label="Purchase amount"
          type="range"
          min={50_000}
          max={600_000}
          step={5_000}
          value={twist.purchaseAmountCents}
          onChange={(event) => onChange({ purchaseAmountCents: Number(event.target.value) }, 280)}
          className="mt-2 w-full"
        />
      </label>
      <label className="rounded-2xl border border-line bg-surface px-3 py-1 text-sm">
        <span className="block text-xs text-muted">Market shock</span>
        <select
          data-testid="market-shock"
          aria-label="Market shock"
          value={String(twist.marketShock)}
          onChange={(event) => onChange({ marketShock: Number(event.target.value) }, 0)}
          className="mt-1 w-full bg-transparent text-ink"
        >
          <option value="0">No shock</option>
          <option value="0.1">Down 10%</option>
          <option value="0.2">Down 20%</option>
        </select>
      </label>
      <label className="rounded-2xl border border-line bg-surface px-3 py-1 text-sm">
        <span className="flex items-center justify-between text-xs text-muted">
          Checking reserve
          <span className="font-mono text-ink">{plainDollars(twist.reserveFloorCents)}</span>
        </span>
        <input
          data-testid="reserve-floor"
          aria-label="Checking reserve"
          type="range"
          min={0}
          max={150_000}
          step={5_000}
          value={twist.reserveFloorCents}
          onChange={(event) => onChange({ reserveFloorCents: Number(event.target.value) }, 280)}
          className="mt-2 w-full"
        />
      </label>
    </div>
  );
}
