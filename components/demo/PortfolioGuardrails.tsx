/**
 * @module
 * Protected-asset panel for Capital Studio.
 * Buttons draft a restriction. They do not save it and they do not sell anything.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Button } from "@/components/ui";
import { PolicyConfirmation } from "@/components/demo/PolicyConfirmation";
import { humanizeEngineText } from "@/components/demo/policyCopy";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import type { DemoAction } from "@/components/demo/state/types";
import type { GuardrailModel } from "@/components/demo/view-model/types";

/**
 * Lists restrictions and the holdings they can cover.
 *
 * @param props.guardrails - Policies, holdings, and the working or error phase.
 * @param props.dispatch - Sends a draft, save, discard, or confirmed removal.
 * @returns The panel. A fixture screen that omits `guardrails` does not render it.
 * Side effects: local state for the removal prompt, and focus when that prompt opens.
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
  const removalRef = useRef<HTMLDivElement>(null);
  const busy = guardrails.phase === "working";
  const notice = guardrails.notice ? humanizeEngineText(guardrails.notice) : null;

  useEffect(() => {
    if (pendingRemoval) removalRef.current?.focus();
  }, [pendingRemoval]);

  return (
    <section
      className={`${panelClass} p-4 sm:p-5`}
      aria-labelledby="guardrails-heading"
      aria-busy={busy}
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
      {notice ? (
        <p
          className={`mt-3 text-sm ${guardrails.phase === "error" ? "text-copper" : "text-ink"}`}
          role={guardrails.phase === "error" ? "alert" : "status"}
          data-testid="guardrail-notice"
        >
          {notice}
        </p>
      ) : null}
      {guardrails.draft ? (
        <div className="mt-3">
          <PolicyConfirmation
            draft={guardrails.draft}
            busy={busy}
            onSave={() => dispatch({ type: "guardrail-save" })}
            onDiscard={() => dispatch({ type: "guardrail-discard" })}
          />
        </div>
      ) : null}
      <h4 className="mt-4 text-sm font-medium text-ink">Saved restrictions</h4>
      <ul className="mt-2 space-y-2">
        {guardrails.policies.length === 0 ? (
          <li className="rounded-xl border border-dashed border-line px-3 py-3 text-sm text-muted">
            No saved restriction. Protect or Avoid selling drafts one. It is not kept until you save
            it.
          </li>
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
                <div
                  ref={removalRef}
                  className="mt-2 outline-none"
                  tabIndex={-1}
                  role="group"
                  aria-label={`Confirm removal of ${policy.instrumentKey}`}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setPendingRemoval(null);
                  }}
                >
                  <p className="text-sm text-ink">
                    Removing this restriction lets a later plan propose a modeled sale. The current
                    rule stays until you confirm.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="danger"
                      disabled={busy}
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
                      disabled={busy}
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
                    disabled={busy}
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
      <h4 className="mt-4 text-sm font-medium text-ink">Holdings</h4>
      {guardrails.holdings.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No holdings are in this session.</p>
      ) : (
        <ul className="mt-2 space-y-2">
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
                  disabled={busy}
                  aria-label={`Protect ${holding.symbol}`}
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
                  disabled={busy}
                  aria-label={`Avoid selling ${holding.symbol}`}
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
      )}
      <form
        className="mt-4 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const message = sentence.trim();
          if (!message || busy) return;
          dispatch({ type: "guardrail-ask", message });
          setSentence("");
        }}
      >
        <label className="min-w-[12rem] flex-1 text-sm" htmlFor="guardrail-sentence">
          <span className="sr-only">Describe a restriction</span>
          <input
            id="guardrail-sentence"
            className="w-full rounded-xl border border-line bg-canvas px-3 py-2"
            value={sentence}
            disabled={busy}
            onChange={(event) => setSentence(event.target.value)}
            placeholder="Protect a holding by symbol"
          />
        </label>
        <Button type="submit" variant="secondary" disabled={busy || sentence.trim().length === 0}>
          Draft restriction
        </Button>
      </form>
    </section>
  );
}
