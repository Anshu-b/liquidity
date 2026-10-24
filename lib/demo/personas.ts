/**
 * @module
 * Loads and validates the committed demo fixtures.
 *
 * Importing this module parses JSON at load time. A drifted fixture fails the
 * process immediately instead of rendering a half-valid persona. The finance
 * engine must not import this module; tests and the demo shell pass the parsed
 * seeds in as ordinary arguments.
 */
import alexJson from "@/data/demo/alex.json";
import alexExpectedJson from "@/data/demo/alex.expected.json";
import jordanJson from "@/data/demo/jordan.json";
import jordanExpectedJson from "@/data/demo/jordan.expected.json";
import edgeCasesJson from "@/data/testing/edge-cases.json";
import invalidIngestionJson from "@/data/testing/invalid-ingestion.json";
import { personaSeedSchema } from "@/lib/demo/schema";
import type { PersonaSeed } from "@/lib/demo/schema";
import { alexOracleSchema, edgeCaseCatalogSchema, jordanOracleSchema } from "@/lib/demo/oracles";
import type { AlexOracle, EdgeCaseCatalog, JordanOracle } from "@/lib/demo/oracles";

/** Parsed Alex seed. Throws at import time if `alex.json` leaves the contract. */
export const alexPersona: PersonaSeed = personaSeedSchema.parse(alexJson);

/** Parsed Alex oracle. Throws at import time if the expected file drifts. */
export const alexOracle: AlexOracle = alexOracleSchema.parse(alexExpectedJson);

/** Parsed Jordan seed. */
export const jordanPersona: PersonaSeed = personaSeedSchema.parse(jordanJson);

/** Parsed Jordan oracle. */
export const jordanOracle: JordanOracle = jordanOracleSchema.parse(jordanExpectedJson);

/** The twelve hidden edge-case briefs, in file order. */
export const edgeCaseCatalog: EdgeCaseCatalog = edgeCaseCatalogSchema.parse(edgeCasesJson);

/**
 * Raw invalid fixture. It is intentionally not parsed on import.
 * Callers pass it to `personaSeedSchema.safeParse`.
 */
export const invalidIngestionFixture: unknown = invalidIngestionJson;

/** Public demo seeds in switcher order. */
export const demoPersonas: readonly PersonaSeed[] = [alexPersona, jordanPersona];
