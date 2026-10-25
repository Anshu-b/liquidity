/**
 * Opt-in Alpaca daily-bar probe. Unit tests do not run this file.
 * It loads `.env.local` when present and never prints a key, a header, or a bar.
 *
 * Exit 0 when the gate is closed or both probed symbols return live bars.
 * Exit 1 when the gate is open and a symbol falls back to a fixture.
 */
import { existsSync, readFileSync } from "node:fs";
import { annualizedVolatilityFromCloses } from "@/lib/finance";
import { createAlpacaMarketAdapter } from "@/lib/providers";
import { readMarketDataGate } from "@/lib/providers/marketDataGate";
import { redactSecrets } from "@/lib/providers/redact";
import type { AlpacaSeries } from "@/lib/providers/alpaca";

loadEnvFile(".env");
loadEnvFile(".env.local");

const gate = readMarketDataGate();
if (!gate.liveCallsPermitted) {
  console.log(
    redactSecrets(
      `status=skip provenance=fixture bars=0 volatility=unavailable factor=unavailable ${gate.reason}`,
    ),
  );
  console.log("No credential values were printed.");
  process.exit(0);
}

const today = new Date().toISOString().slice(0, 10);
const result = await createAlpacaMarketAdapter().readDailyBars({
  sessionId: "smoke-market",
  asOfDate: today,
  instruments: [
    { instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" },
    { instrumentKey: "CRYPTO:BTC/USD", symbol: "BTC/USD", assetKind: "crypto" },
  ],
});

let failed = result.provenance !== "live";
for (const series of result.series) {
  const row = formatSeries(series);
  if (series.provenance !== "live" || series.bars.length === 0) failed = true;
  console.log(redactSecrets(row));
}
console.log(
  redactSecrets(
    `status=${failed ? "fail" : "pass"} provenance=${result.provenance} feed=${result.feed ?? "none"}`,
  ),
);
console.log("No credential values were printed.");
process.exitCode = failed ? 1 : 0;

/**
 * @param series - One probed symbol.
 * @returns A single line of status, provenance, bar count, and volatility.
 * Side effects: none.
 */
function formatSeries(series: AlpacaSeries): string {
  const kind = series.assetKind === "crypto" ? "crypto" : "stock";
  let volatility = "unavailable";
  let factor = "unavailable";
  if (series.provenance === "live" && series.bars.length > 0) {
    try {
      const value = annualizedVolatilityFromCloses(
        series.bars.map((bar) => bar.close),
        kind,
      );
      if (value !== null) {
        volatility = value.toFixed(8);
        factor = kind === "crypto" ? "365" : "252";
      }
    } catch {
      volatility = "unavailable";
    }
  }
  const status = series.provenance === "live" && series.bars.length > 0 ? "pass" : "fail";
  return [
    `status=${status}`,
    `provenance=${series.provenance}`,
    `source=${series.source}`,
    `symbol=${series.symbol}`,
    `feed=${series.feed ?? "none"}`,
    `bars=${series.bars.length}`,
    `volatility=${volatility}`,
    `factor=${factor}`,
  ].join(" ");
}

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
