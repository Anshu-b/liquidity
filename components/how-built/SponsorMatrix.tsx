/**
 * @module
 * One card per adapter. Status words describe when that adapter can run.
 * This page does not call health checks, and it does not say Connected.
 */
import { StatusPill, type StatusTone } from "@/components/ui";

const SPONSORS: readonly {
  service: string;
  status: string;
  tone: StatusTone;
  why: string;
  operation: string;
  reference: string;
  simulated: string;
}[] = [
  {
    service: "Claude",
    status: "Live when verified",
    tone: "attention",
    why: "Explain a plan a person can already see. It must not calculate or approve.",
    operation: "Messages API when a key is set. Otherwise Ask quotes the plan's explanation facts.",
    reference: "A live answer names its request. A fixture answer does not.",
    simulated: "Fixture answers are deterministic quotations. They are labeled fixture.",
  },
  {
    service: "CREAO",
    status: "Live when verified",
    tone: "attention",
    why: "Investigate a broken plan without blocking approval.",
    operation:
      "A v2 run when a key and agent id are set. Otherwise the chip stays fixture or failed.",
    reference: "A finished live run stores an external reference. A fixture does not.",
    simulated: "A pending or fixture chip is not a completed agent run.",
  },
  {
    service: "Nessie",
    status: "Live when verified",
    tone: "attention",
    why: "Read a sandbox account and, after approval, post a transfer.",
    operation:
      "Sandbox read and transfer only after a live acknowledgement. A missing credential stays not configured.",
    reference: "A posted transfer names a provider reference. Simulation does not.",
    simulated: "Approval without that acknowledgement is labeled simulation only.",
  },
  {
    service: "Convex",
    status: "Memory or deployment",
    tone: "attention",
    why: "Session-scoped accounts, plans, work items, and an append-only audit.",
    operation: "Session rows when a deployment URL is set. Otherwise the in-memory gateway.",
    reference: "A deployment row has a document id. Memory does not claim one.",
    simulated: "The in-memory gateway keeps the audit for the demo session and says so.",
  },
  {
    service: "CRS",
    status: "Not configured",
    tone: "neutral",
    why: "Optional credit context. Not required for the Alex path.",
    operation: "Cut. No test credit report is read and no score is invented.",
    reference: "No report id",
    simulated: "Not simulated. The row stays unavailable.",
  },
  {
    service: "Auth0",
    status: "Not configured",
    tone: "neutral",
    why: "Optional sign-in. It must not gate /demo.",
    operation: "Not wired. The demo stays anonymous.",
    reference: "No login callback",
    simulated: "Not simulated.",
  },
  {
    service: "Market prices",
    status: "Live when the gate is open",
    tone: "attention",
    why: "Optional daily bars for volatility. Sale marks stay the scenario seed.",
    operation:
      "Alpaca daily bars when the market-data gate is open and keys are set. Otherwise scenario marks.",
    reference: "A live bar is labeled live. A seed mark is labeled scenario.",
    simulated:
      "Jordan's sale prices are scenario assumptions unless the value observation is live.",
  },
  {
    service: "FHFA",
    status: "Not configured",
    tone: "neutral",
    why: "Optional house-price index. Only with a sourced series.",
    operation: "Cut. No house-price index is fetched.",
    reference: "No observation",
    simulated: "The property uses valuation method scenario assumption. No index ratio is applied.",
  },
];

/**
 * Sponsor evidence grid.
 *
 * @returns One card per adapter. CRS, Auth0, and FHFA stay not configured.
 * Side effects: none.
 */
export function SponsorMatrix() {
  return (
    <section aria-labelledby="sponsors-heading">
      <h2 id="sponsors-heading" className="text-2xl font-semibold tracking-tight text-ink">
        Sponsor evidence
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
        Hyphenate, Visa, and Microsoft name challenge tracks. They are not runtime APIs in this
        repository. Claude, CREAO, Nessie, and market prices run when their credentials and gates
        are set. CRS, Auth0, and FHFA stay not configured. This page does not mark any card
        Connected.
      </p>
      <ul className="mt-6 grid gap-3 md:grid-cols-2">
        {SPONSORS.map((sponsor) => (
          <li key={sponsor.service} className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-ink">{sponsor.service}</h3>
              <StatusPill label={sponsor.status} tone={sponsor.tone} />
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <div>
                <dt className="font-medium text-ink">Why it mattered</dt>
                <dd className="text-muted">{sponsor.why}</dd>
              </div>
              <div>
                <dt className="font-medium text-ink">Actual operation</dt>
                <dd className="text-muted">{sponsor.operation}</dd>
              </div>
              <div>
                <dt className="font-medium text-ink">Request or reference</dt>
                <dd className="font-mono text-xs text-muted">{sponsor.reference}</dd>
              </div>
              <div>
                <dt className="font-medium text-ink">What is simulated</dt>
                <dd className="text-muted">{sponsor.simulated}</dd>
              </div>
              <div>
                <dt className="font-medium text-ink">Proof URL</dt>
                <dd className="text-muted">Unavailable</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
