/**
 * @module
 * Architecture route `/how-built`. Points at the repo docs. It does not claim
 * that any sponsor API has been called.
 */
import type { Metadata } from "next";
import { Badge, Card, StatusPill } from "@/components/ui";

export const metadata: Metadata = {
  title: "How we built it",
};

const PROVIDERS = [
  { name: "Claude", purpose: "Explain a plan. Cannot calculate or execute." },
  { name: "CREAO", purpose: "Recovery investigator after a plan becomes invalid." },
  { name: "Nessie", purpose: "Sandbox bank read and transfer, only when verified." },
  { name: "Convex", purpose: "Sessions, work items, and the audit log." },
] as const;

/**
 * How-built placeholder.
 *
 * @returns Honest integration status for the scaffold: nothing is connected.
 * Side effects: none.
 */
export default function HowBuiltPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">How we built it</h1>
        <Badge tone="neutral">Placeholder</Badge>
      </div>
      <p className="max-w-2xl text-muted">
        The architecture essay, sponsor evidence, and trace walkthrough are not written as a page
        yet. The source of truth in the repo is{" "}
        <span className="font-mono">docs/ARCHITECTURE.md</span> and{" "}
        <span className="font-mono">docs/PLAN.md</span>. No sponsor call has been made.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {PROVIDERS.map((provider) => (
          <Card key={provider.name} eyebrow={provider.name} title="Not configured">
            <StatusPill label="Not configured" tone="neutral" />
            <p className="mt-3 text-sm text-muted">{provider.purpose}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
