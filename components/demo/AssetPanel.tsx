/**
 * @module
 * Jordan's asset stack. Property equity is labeled not spendable.
 */
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { AssetCardModel } from "@/components/demo/view-model/types";

/**
 * Asset cards.
 *
 * @param props - Cards from the capital model.
 * @returns A stack. Equity is not presented as cash.
 * Side effects: none.
 */
export function AssetPanel({ assets }: { assets: AssetCardModel[] }) {
  return (
    <ul className="space-y-3">
      {assets.map((asset) => (
        <li key={asset.id} className={`${panelClass} p-4`}>
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-sm font-medium text-ink">{asset.name}</h3>
            <span className={eyebrowClass}>{asset.badge}</span>
          </div>
          <div className="mt-2">
            <MoneyFigure amountCents={asset.amountCents} size="md" label={asset.name} />
          </div>
          <ul className="mt-2 space-y-1">
            {asset.lines.map((line) => (
              <li key={line} className="text-sm text-muted">
                {line}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
