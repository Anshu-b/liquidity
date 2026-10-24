/**
 * @module
 * One card per adapter. Status words match ProviderConnectionStatus.
 * Nothing here is marked connected.
 */
import { StatusPill } from "@/components/ui";

const SPONSORS = [
  {
    service: "Claude",
    why: "Explain a plan a person can already see. It must not calculate or approve.",
    operation: "None. Messages API was not called.",
    reference: "No request id",
    simulated: "Ask answers are deterministic quotations of fixture ids.",
  },
  {
    service: "CREAO",
    why: "Investigate a broken plan without blocking approval.",
    operation: "None. No v2 run was started.",
    reference: "No run id",
    simulated: "The demo shows a pending chip and an audit row that says the call was not sent.",
  },
  {
    service: "Nessie",
    why: "Read a sandbox account and, after approval, post a transfer.",
    operation: "None. No sandbox GET or POST.",
    reference: "No provider reference",
    simulated: "Approval withholds execution and labels the result simulation only.",
  },
  {
    service: "Convex",
    why: "Session-scoped accounts, plans, work items, and an append-only audit.",
    operation: "None. No deployment and no generated client.",
    reference: "No document id",
    simulated: "A local reducer keeps the audit for the demo session.",
  },
  {
    service: "CRS",
    why: "Optional credit context. Not required for the Alex path.",
    operation: "None.",
    reference: "No report id",
    simulated: "Not simulated. The row stays unavailable.",
  },
  {
    service: "Auth0",
    why: "Optional sign-in. It must not gate /demo.",
    operation: "None.",
    reference: "No login callback",
    simulated: "Not simulated. The demo stays anonymous.",
  },
  {
    service: "Market prices",
    why: "Optional marks for securities and crypto.",
    operation: "None.",
    reference: "No quote id",
    simulated: "Jordan's marks are scenario assumptions, labeled as such.",
  },
  {
    service: "FHFA",
    why: "Optional house-price index. Only with a sourced series.",
    operation: "None. No index series is shipped.",
    reference: "No observation",
    simulated: "The property uses valuation method scenario_assumption. No index ratio is applied.",
  },
] as const;

/**
 * Sponsor evidence grid.
 *
 * @returns Cards whose status is Not configured.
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
        repository. The cards below are the adapters. A card is listed only to say it was not
        called.
      </p>
      <ul className="mt-6 grid gap-3 md:grid-cols-2">
        {SPONSORS.map((sponsor) => (
          <li key={sponsor.service} className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-ink">{sponsor.service}</h3>
              <StatusPill label="Not configured" tone="neutral" />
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
