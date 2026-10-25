/**
 * Reports which environment variables are present.
 * Prints SET or MISSING. Never prints the value.
 *
 * Exit 0 always for the default report. Pass `--strict` to exit 1 when a
 * variable marked required-for-sponsors is missing. A missing key is the
 * expected scaffold state and is not a failed unit test.
 */
const VARIABLES: { name: string; sponsor: boolean; purpose: string }[] = [
  { name: "NEXT_PUBLIC_CONVEX_URL", sponsor: true, purpose: "Convex client URL" },
  { name: "CONVEX_DEPLOYMENT", sponsor: true, purpose: "Convex deployment name" },
  { name: "CONVEX_DEPLOY_KEY", sponsor: false, purpose: "Convex production deploy key" },
  { name: "ANTHROPIC_API_KEY", sponsor: true, purpose: "Claude server key" },
  { name: "ANTHROPIC_MODEL", sponsor: true, purpose: "Claude model id" },
  { name: "CREAO_API_KEY", sponsor: true, purpose: "CREAO v2 project key" },
  { name: "CREAO_AGENT_ID", sponsor: true, purpose: "CREAO hosted agent id" },
  { name: "CREAO_API_BASE_URL", sponsor: true, purpose: "CREAO API base URL" },
  { name: "NESSIE_API_KEY", sponsor: true, purpose: "Nessie sandbox key" },
  { name: "NESSIE_BASE_URL", sponsor: true, purpose: "Nessie base URL" },
  { name: "NESSIE_TEST_CUSTOMER_ID", sponsor: false, purpose: "Nessie sandbox customer id" },
  {
    name: "NESSIE_TEST_CHECKING_ACCOUNT_ID",
    sponsor: false,
    purpose: "Nessie sandbox checking id",
  },
  { name: "NESSIE_TEST_SAVINGS_ACCOUNT_ID", sponsor: false, purpose: "Nessie sandbox savings id" },
  { name: "CRS_BASE_URL", sponsor: false, purpose: "CRS sandbox base URL" },
  { name: "CRS_API_KEY", sponsor: false, purpose: "CRS sandbox key" },
  { name: "AUTH0_DOMAIN", sponsor: false, purpose: "Auth0 domain" },
  { name: "AUTH0_CLIENT_ID", sponsor: false, purpose: "Auth0 client id" },
  { name: "AUTH0_CLIENT_SECRET", sponsor: false, purpose: "Auth0 client secret" },
  { name: "AUTH0_SECRET", sponsor: false, purpose: "Auth0 session secret" },
  { name: "APP_BASE_URL", sponsor: false, purpose: "Public app origin" },
  { name: "DEMO_SESSION_SECRET", sponsor: true, purpose: "Demo cookie signing secret" },
  { name: "MARKET_DATA_API_KEY", sponsor: false, purpose: "Optional market data key" },
  { name: "ALPACA_API_KEY_ID", sponsor: false, purpose: "Alpaca market data key id" },
  { name: "ALPACA_API_SECRET_KEY", sponsor: false, purpose: "Alpaca market data secret" },
  { name: "ALPACA_DATA_BASE_URL", sponsor: false, purpose: "Alpaca data API origin" },
  { name: "ALPACA_STOCK_FEED", sponsor: false, purpose: "Alpaca stock feed name" },
  {
    name: "LIQUIDITY_ENABLE_LIVE_MARKET_DATA",
    sponsor: false,
    purpose: "Live market data flag, default off",
  },
  {
    name: "LIQUIDITY_ENABLE_ASSET_POLICIES",
    sponsor: false,
    purpose: "Asset policy flag, empty means on",
  },
  { name: "VERCEL_ORG_ID", sponsor: false, purpose: "Vercel org id, deploy plan only" },
  { name: "VERCEL_PROJECT_ID", sponsor: false, purpose: "Vercel project id, deploy plan only" },
];

const strict = process.argv.includes("--strict");
let missingSponsor = 0;

for (const variable of VARIABLES) {
  const raw = process.env[variable.name];
  const present = typeof raw === "string" && raw.trim().length > 0;
  if (!present && variable.sponsor) {
    missingSponsor += 1;
  }
  const scope = variable.sponsor ? "sponsor" : "optional";
  console.log(`${present ? "SET" : "MISSING"}\t${scope}\t${variable.name}\t${variable.purpose}`);
}

console.log(
  "No values were printed. MISSING is expected until the owner supplies credentials outside git.",
);

if (strict && missingSponsor > 0) {
  console.error(`${missingSponsor} sponsor-path variable(s) missing.`);
  process.exitCode = 1;
}
