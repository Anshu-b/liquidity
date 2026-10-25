/**
 * @module
 * Four account tiles for Alex.
 */
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { StaggerItem, StaggerList } from "@/components/motion";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { AccountCardModel } from "@/components/demo/view-model/types";

/**
 * Checking, savings, card, and brokerage.
 *
 * @param props - Cards from the screen model.
 * @returns A responsive grid. It does not read balances itself.
 * Side effects: none.
 */
export function AccountGrid({ accounts }: { accounts: AccountCardModel[] }) {
  return (
    <StaggerList className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {accounts.map((account) => (
        <StaggerItem key={account.id} className={`${panelClass} p-4`}>
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-sm font-medium text-ink">{account.name}</h3>
            <span className={`${eyebrowClass} text-right`}>{account.badge}</span>
          </div>
          <div className="mt-3">
            <MoneyFigure amountCents={account.amountCents} size="md" label={account.name} />
          </div>
          <p className="mt-2 text-sm leading-snug text-muted">{account.caption}</p>
        </StaggerItem>
      ))}
    </StaggerList>
  );
}
