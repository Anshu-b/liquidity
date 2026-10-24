/**
 * @module
 * Protected-asset panel for Capital Studio.
 * Buttons draft a restriction. They do not save it and they do not sell anything.
 */
"use client";

import { useState } from "react";
import { Badge, Button } from "@/components/ui";
import { PolicyConfirmation } from "@/components/demo/PolicyConfirmation";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import type { DemoAction } from "@/components/demo/state/types";
import type { GuardrailModel } from "@/components/demo/view-model/types";

/**
 * Lists restrictions and the holdings they can cover.
 *
 * @param props.guardrails - Policies and holdings from the live snapshot.
 * @param props.dispatch - Sends a draft, save, discard, or confirmed removal.
 * @returns The panel. A fixture screen that omits `guardrails` does not render it.
 * Side effects: local state for the removal prompt only.
 */
export function PortfolioGuardrails({
  guardrails,
  dispatch,
}: {
  guardrails: GuardrailModel;
  dispatch: (action: DemoAction) => void;
}) {
  const [pendingRemoval, setPendingRemoval] = useState<string | null>(null);
  const [sentence, setSentence] = useState("");
  return (
    <section
      className={`${panelClass} p-4 sm:p-5`}
      aria-labelledby="guardrails-heading"
      data-testid="portfolio-guardrails"
    >
      <p className={eyebrowClass}>Portfolio guardrails</p>
      <h3 id="guardrails-heading" className="mt-2 text-lg font-semibold text-ink">
        Protected assets
      </h3>
      <p className="mt-2 text-sm text-muted">
        A restriction is saved only from Save restriction. Chat can draft one. Nothing here places a
        trade.
      </p>
      {guardrails.notice ? (
        <p className="mt-3 text-sm text-ink" role="status">
          {guardrails.notice}
        </p>
      ) : null}
      {guardrails.draft ? (
        <div className="mt-3">
          <PolicyConfirmation
            draft={guardrails.draft}
            onSave={() => dispatch({ type: "guardrail-save" })}
            onDiscard={() => dispatch({ type: "guardrail-discard" })}
          />
        </div>
      ) : null}
      <ul className="mt-4 space-y-2">
        {guardrails.policies.length === 0 ? (
          <li className="text-sm text-muted">No saved restriction.</li>
        ) : (
          guardrails.policies.map((policy) => (
            <li key={policy.id} className="rounded-xl border border-line px-3 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-ink">{policy.instrumentKey}</span>
                <Badge tone="danger">{policy.ruleLabel}</Badge>
                <Badge>{policy.scopeLabel}</Badge>
              </div>
              <p className="mt-1 text-sm text-muted">{policy.detail}</p>
              {pendingRemoval === policy.id ? (
                <div className="mt-2">
                  <p className="text-sm text-ink">
                    Removing this restriction lets a later plan propose a modeled sale. The current
                    rule stays until you confirm.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="danger"
                      onClick={() => {
                        setPendingRemoval(null);
                        dispatch({ type: "guardrail-remove", policyId: policy.id });
                      }}
                    >
                      Confirm removal
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setPendingRemoval(null)}
                    >
                      Keep restriction
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setPendingRemoval(policy.id)}
                  >
                    Remove restriction
                  </Button>
                </div>
              )}
            </li>
          ))
        )}
      </ul>
      <ul className="mt-4 space-y-2">
        {guardrails.holdings.map((holding) => (
          <li
            key={holding.holdingId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2"
          >
            <div>
              <p className="text-sm font-medium text-ink">
                {holding.symbol}{" "}
                <span className="font-normal text-muted">
                  {holding.units} units · {holding.accountName}
                </span>
              </p>
              <p className="font-mono text-xs text-muted" title={holding.restrictionLabel}>
                {holding.instrumentKey} · {holding.restrictionLabel}
                {holding.restrictionLabel === "Never sell" ? " · Locked" : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  dispatch({
                    type: "guardrail-holding",
                    holdingId: holding.holdingId,
                    rule: "never_sell",
                  })
                }
              >
                Protect
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  dispatch({
                    type: "guardrail-holding",
                    holdingId: holding.holdingId,
                    rule: "avoid_selling",
                  })
                }
              >
                Avoid selling
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const message = sentence.trim();
          if (!message) return;
          dispatch({ type: "guardrail-ask", message });
          setSentence("");
        }}
      >
        <label className="min-w-[12rem] flex-1 text-sm">
          <span className="sr-only">Describe a restriction</span>
          <input
            className="w-full rounded-xl border border-line bg-canvas px-3 py-2"
            value={sentence}
            onChange={(event) => setSentence(event.target.value)}
            placeholder="Protect a holding by symbol"
            aria-label="Describe a restriction"
          />
        </label>
        <Button type="submit" variant="secondary">
          Draft restriction
        </Button>
      </form>
    </section>
  );
}
