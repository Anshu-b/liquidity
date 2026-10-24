/**
 * Opt-in live probe. Unit tests do not run this file.
 * It loads `.env.local` when present and never prints a value from it.
 *
 * Exit 0 when every configured provider passes or is skipped.
 * Exit 1 when a configured provider fails.
 */
import { existsSync, readFileSync } from "node:fs";
import { probeProviders, smokeExitCode } from "@/lib/providers/smoke";

loadEnvFile(".env");
loadEnvFile(".env.local");

const results = await probeProviders(process.env);
for (const result of results) {
  console.log(`${result.provider}\t${result.outcome.toUpperCase()}\t${result.detail}`);
}
console.log("No credential values were printed.");
process.exitCode = smokeExitCode(results);

/**
 * Copies unset keys from a dotenv file. Existing process values win.
 *
 * @param path - Repo-relative file. Missing files are ignored.
 * Side effects: may set `process.env` entries. Does not log file contents.
 */
function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;
    const name = trimmed.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) continue;
    if (process.env[name] !== undefined && process.env[name] !== "") continue;
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[name] = value;
  }
}
