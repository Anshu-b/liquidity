/**
 * @module
 * Approval drawer. Approve is a user decision. It does not post.
 */
"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui";
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { eyebrowClass } from "@/components/demo/chrome";
import type { DemoAction } from "@/components/demo/state/types";
import type { ApprovalModel } from "@/components/demo/view-model/types";

/**
 * Right-hand approval dialog.
 *
 * @param props - Drawer model and dispatcher. Renders nothing when closed.
 * @returns A modal dialog.
 * Side effects: moves focus into the dialog while it is open.
 */
export function ApprovalDrawer({
  approval,
  dispatch,
}: {
  approval: ApprovalModel;
  dispatch: (action: DemoAction) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!approval.open) {
      return;
    }
    closeRef.current?.focus();
  }, [approval.open]);

  if (!approval.open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/40">
      <button
        type="button"
        aria-label="Close approval drawer"
        className="h-full flex-1 cursor-default"
        onClick={() => dispatch({ type: "close-approval" })}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-title"
        className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-surface p-6 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className={eyebrowClass}>Approval required</p>
            <h2 id="approval-title" className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              {approval.title}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={() => dispatch({ type: "close-approval" })}
            className="rounded-full border border-line px-3 py-1 text-sm"
          >
            Close
          </button>
        </div>
        <p className="mt-4 text-sm text-muted">{approval.summary}</p>
        <div className="mt-4">
          <MoneyFigure
            amountCents={approval.total.amountCents}
            size="xl"
            label="Amount to approve"
          />
        </div>
        <p className="mt-1 text-xs text-muted">{approval.total.note}</p>
        <ul className="mt-4 space-y-3">
          {approval.rows.map((row) => (
            <li key={row.id} className="rounded-xl border border-line p-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-ink">{row.title}</p>
                <MoneyFigure amountCents={row.amountCents} size="sm" label={row.title} />
              </div>
              <p className="mt-1 text-xs text-muted">{row.detail}</p>
            </li>
          ))}
        </ul>
        <h3 className="mt-6 text-sm font-semibold text-ink">Gateway checks</h3>
        <ul className="mt-2 space-y-2">
          {approval.checks.map((check) => (
            <li key={check.id} className="flex gap-2 text-sm">
              <span aria-hidden="true" className={check.passed ? "text-forest" : "text-copper"}>
                {check.passed ? "✓" : "!"}
              </span>
              <span>
                <span className="sr-only">{check.passed ? "Passed. " : "Not passed. "}</span>
                {check.label}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-muted">
          {approval.executionLabel}
        </p>
        <p className="mt-3 font-mono text-[11px] text-muted">Key {approval.idempotencyKey}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button disabled={approval.disabled} onClick={() => dispatch({ type: "approve" })}>
            {approval.title}
          </Button>
          <Button variant="secondary" onClick={() => dispatch({ type: "reject-plan" })}>
            Reject
          </Button>
          <Button variant="secondary" onClick={() => dispatch({ type: "ask", promptId: "card" })}>
            Ask why
          </Button>
        </div>
        {approval.disabledReason ? (
          <p className="mt-3 text-sm text-copper">{approval.disabledReason}</p>
        ) : null}
      </div>
    </div>
  );
}
