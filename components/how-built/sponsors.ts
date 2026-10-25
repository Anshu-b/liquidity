/**
 * @module
 * Products with a real call site or a design file this repository implements.
 * Cut adapters and challenge tracks are not listed.
 */

/** One product card. Accent is section chrome. The logo file keeps its own colors. */
export interface SponsorProfile {
  id: string;
  name: string;
  /** Short call-site label. Not a connection status. */
  path: string;
  logo: { src: string; alt: string; width: number; height: number };
  /** CSS color for the card rail. Not applied to the logo. */
  accent: string;
  why: string;
  fit: string;
  where: string;
  tradeoff: string;
  href?: string;
}

/** Official design file linked from the landing and demo frame maps. */
export const FIGMA_FILE_URL = "https://www.figma.com/design/xGGE4pCIWR49jnvTwEe6tr";

/**
 * Sponsor products this build actually uses.
 *
 * @returns The card copy, in reading order. Logos are local files under `public/sponsors`.
 * Side effects: none.
 */
export function sponsorProfiles(): readonly SponsorProfile[] {
  return SPONSORS;
}

const SPONSORS: readonly SponsorProfile[] = [
  {
    id: "claude",
    name: "Claude",
    path: "POST /api/assistant",
    logo: { src: "/sponsors/claude.svg", alt: "Claude logo", width: 24, height: 24 },
    accent: "#D97757",
    why: "Ask has to explain a plan the engine already chose. The model is not allowed to pick a different one.",
    fit: "The call is a single Messages request with no tools. A dollar figure that is not in the engine's fact list is thrown away, and the route quotes those facts instead.",
    where:
      "lib/agents/explainer posts to api.anthropic.com/v1/messages from POST /api/assistant. With no API key, that answer is a fixture quotation, not a model run.",
    tradeoff:
      "OpenAI and Gemini can return constrained JSON too. We gave up tool use, so this call cannot approve, execute, or write a balance.",
  },
  {
    id: "creao",
    name: "CREAO",
    path: "POST /api/recovery",
    logo: { src: "/sponsors/creao.svg", alt: "CREAO logo", width: 933, height: 224 },
    accent: "#141413",
    why: "When a plan breaks, something has to propose a recovery without blocking the person who approves.",
    fit: "The hosted run is asynchronous. Its proposal is not stored as a new balance. The engine recomputes, and a candidate whose sale does not match a verified holding is left out.",
    where:
      "lib/providers/creao calls POST /runs and GET /runs/{id} on agent.creao.ai. The handlers are POST and GET /api/recovery. A missing key or agent id stays a fixture chip, not a finished run.",
    tradeoff:
      "A tool-calling loop on Claude or OpenAI could live in this process. We gave that up. A developer.creao.ai project key is rejected; the live path uses the app trigger.",
  },
  {
    id: "convex",
    name: "Convex",
    path: "Session store",
    logo: { src: "/sponsors/convex.svg", alt: "Convex logo", width: 24, height: 24 },
    accent: "#EE342F",
    why: "Each demo is an isolated session: accounts, the plan, the audit chain, and the extension pairing code.",
    fit: "The Next handler runs the engine, then calls a mutation. Convex does not import the optimizer. With a deployment URL, getWorkspaceSnapshot reruns when those rows change. There is no poll.",
    where:
      "convex/schema.ts holds the rows. convex/extension.ts stores a SHA-256 of the pairing code, not the code. app/api/_lib/gateway.ts uses HTTP when a deployment URL is set, and the same functions in memory otherwise. lib/api/live.ts is the browser subscription.",
    tradeoff:
      "Supabase would give Postgres, and Firebase a similar document model. We gave up SQL joins. No deployment URL means an in-memory gateway, not Convex cloud.",
  },
  {
    id: "nessie",
    name: "Capital One Nessie",
    path: "Sandbox bank",
    logo: {
      src: "/sponsors/capital-one.svg",
      alt: "Capital One logo",
      width: 418,
      height: 150,
    },
    accent: "#013d5b",
    why: "The demo needs a bank sandbox that can read accounts and accept a transfer, without linking a real bank.",
    fit: "A transfer is posted only when the sandbox returns a live result and a provider reference. Fixture activity is not copied into the ledger. The browser is not allowed to call execute.",
    where:
      "lib/providers/nessie calls api.nessieisreal.com. app/api/_lib/nessieLedger.ts is the acknowledgement rule. Approval with no live reference records NESSIE_NOT_CONFIGURED and does not post.",
    tradeoff:
      "Plaid covers real institutions. We gave that up on purpose. Nessie stays a sandbox, and missing credentials or seeded account ids keep reads on the fixture.",
  },
  {
    id: "alpaca",
    name: "Alpaca",
    path: "POST /api/liquidation",
    logo: { src: "/sponsors/alpaca.svg", alt: "Alpaca logo", width: 1081, height: 310 },
    accent: "#101010",
    why: "A modeled sale can use historical daily bars for volatility. The sale price stays the scenario mark.",
    fit: "The client is read-only market data. It never calls a trading or brokerage-account endpoint. Live bars require the market-data flag and both keys. Otherwise the route keeps fixture history.",
    where:
      "POST /api/liquidation calls lib/providers/alpaca, which reads data.alpaca.markets only when that gate is open.",
    tradeoff:
      "Polygon also sells daily bars, and adds quotes and trades. We gave those up. The default build sends no Alpaca request.",
  },
  {
    id: "figma",
    name: "Figma",
    path: "Design file",
    logo: { src: "/sponsors/figma.svg", alt: "Figma logo", width: 200, height: 300 },
    accent: "#A259FF",
    why: "The landing page and the demo were drawn as frames before the components that implement them.",
    fit: "Figma is the shared picture of those screens. It is not a runtime API, and this page has no frame. The app does not fetch the file.",
    where:
      "The file is xGGE4pCIWR49jnvTwEe6tr. Frame maps are in components/landing/README.md and components/demo/README.md.",
    tradeoff:
      "Sketch, or laying the pages out only in code, would skip a shared frame file. We gave up a design tool the running app can query.",
    href: FIGMA_FILE_URL,
  },
];
