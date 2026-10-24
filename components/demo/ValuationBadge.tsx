/**
 * @module
 * Valuation method chip. The words carry the meaning; the tone repeats them.
 */
import { Badge } from "@/components/ui";

/**
 * A short valuation label.
 *
 * @param props - Method and date already formatted by the caller.
 * @returns A badge. It does not fetch an index.
 * Side effects: none.
 */
export function ValuationBadge({ method, date }: { method: string; date: string }) {
  return (
    <Badge tone="neutral">
      {method} · {date}
    </Badge>
  );
}
