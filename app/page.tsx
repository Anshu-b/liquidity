/**
 * @module
 * Landing route `/`. Placeholder copy and tokens only. Agent C builds the
 * full story. The headline is the one from the plan so the type scale is real.
 */
import type { Metadata } from "next";
import { Badge, ButtonLink, Card } from "@/components/ui";

export const metadata: Metadata = {
  title: "The smartest money is the money you don't have to move",
};

/**
 * Landing placeholder.
 *
 * @returns Static content. The right-hand card is an illustration, not a balance.
 * Side effects: none.
 */
export default function HomePage() {
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
      <div>
        <Badge tone="neutral">Scaffold placeholder</Badge>
        <h1 className="mt-4 max-w-3xl font-serif text-5xl leading-tight text-ink sm:text-6xl">
          The smartest money is the money you don&apos;t have to move.
        </h1>
        <p className="mt-4 max-w-xl text-base text-muted">
          Liquidity tracks the money available to you, protects tomorrow&apos;s obligations, and
          finds your least-cost way to pay. This page is a shell. The product story is not built
          yet.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href="/demo">Try interactive demo</ButtonLink>
          <ButtonLink href="/how-built" variant="secondary">
            How we built it
          </ButtonLink>
        </div>
      </div>
      <Card eyebrow="Illustration" title="Not a live balance">
        <p className="text-sm text-muted">
          A bill, a checking balance, and a decision not to move money. Drawn with the design tokens
          so the shell is visible. It is not Alex&apos;s ledger and not a bank feed.
        </p>
        <dl className="mt-4 space-y-2 font-mono text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Bill</dt>
            <dd>$3,000</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Decision</dt>
            <dd className="text-forest">Wait — no transfer needed today</dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
