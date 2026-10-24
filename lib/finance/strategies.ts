/**
 * @module
 * Enumerates funding sources that the policy actually allows.
 *
 * Checking above the floor, savings above the floor after settlement, eligible
 * specific tax lots, and existing credit lines with remaining capacity are
 * sources. Hypothetical HELOC and SBLOC rows are reported as excluded, not as
 * sources. Property equity is not a source. Agent A implements this file.
 */
import type { ExcludedInstrument, FundingKind } from "@/lib/contracts";
import type { ProjectionInput } from "@/lib/finance/project";
import { notImplemented } from "@/lib/stub";

/** A source the optimizer may draw, already limited to what is usable. */
export interface FundingSource {
  id: string;
  kind: FundingKind;
  /** Maximum drawable cents after floors, settlement, and capacity. */
  availableCents: number;
  scenarioOnly: boolean;
}

/** Sources plus the instruments that were named and then refused. */
export interface FundingSourceSet {
  sources: FundingSource[];
  excluded: ExcludedInstrument[];
}

/**
 * @param _snapshot - Accounts, policy, and positions for one persona.
 * @returns Usable sources and exclusions. Does not build full plans.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function enumerateFundingSources(_snapshot: ProjectionInput): FundingSourceSet {
  return notImplemented("lib/finance/strategies.ts");
}
