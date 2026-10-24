/**
 * @module
 * Demo fixtures for Agents A and C.
 *
 * Seeds are inputs. `*.expected.json` files are outputs the plan already fixed.
 * Do not import this module from `lib/finance`.
 */
export { personaSeedSchema } from "@/lib/demo/schema";
export type { PersonaSeed } from "@/lib/demo/schema";
export { alexOracleSchema, edgeCaseCatalogSchema, jordanOracleSchema } from "@/lib/demo/oracles";
export type { AlexOracle, EdgeCaseCatalog, JordanOracle } from "@/lib/demo/oracles";
export { assertAlexOracle, assertJordanOracle } from "@/lib/demo/invariants";
export {
  alexOracle,
  alexPersona,
  demoPersonas,
  edgeCaseCatalog,
  invalidIngestionFixture,
  jordanOracle,
  jordanPersona,
} from "@/lib/demo/personas";
