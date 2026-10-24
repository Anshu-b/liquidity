/**
 * Parses the committed fixtures and runs the oracle identities.
 * This does not call the finance engine and does not contact a provider.
 */
import { assertAlexOracle, assertJordanOracle } from "@/lib/demo/invariants";
import {
  alexOracle,
  alexPersona,
  edgeCaseCatalog,
  jordanOracle,
  jordanPersona,
} from "@/lib/demo/personas";

assertAlexOracle(alexPersona, alexOracle);
assertJordanOracle(jordanPersona, jordanOracle);

const ids = edgeCaseCatalog.personas.map((persona) => persona.id).join(", ");
console.log(`Seeds valid. Alex and Jordan oracles match the plan. Edge cases: ${ids}.`);
