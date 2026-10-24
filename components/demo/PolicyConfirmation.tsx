/**
 * @module
 * Explicit confirmation for a restriction draft.
 * Saving is a button. Chat text never confirms by itself.
 */
"use client";

import { Button } from "@/components/ui";
import type { GuardrailDraftModel } from "@/components/demo/view-model/types";

/**
 * Save or discard a draft.
 *
 * @param props.draft - The unconfirmed proposal.
 * @param props.onSave - Persists it. The caller sends the draft id.
 * @param props.onDiscard - Clears the draft locally. The restriction is unchanged.
 * @returns The confirmation card. It is keyboard focusable through its buttons.
 * Side effects: none beyond the click handlers.
 */
export function PolicyConfirmation({
  draft,
  onSave,
  onDiscard,
}: {
  draft: GuardrailDraftModel;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div
      className="rounded-xl border border-forest bg-mint/30 p-4"
      role="region"
      aria-label="Confirm restriction"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        Draft, not saved
      </p>
      <p className="mt-2 text-sm text-ink">{draft.summary}</p>
      <p className="mt-1 font-mono text-xs text-muted">
        {draft.ruleLabel} · {draft.instrumentKey}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" onClick={onSave}>
          Save restriction
        </Button>
        <Button type="button" variant="secondary" onClick={onDiscard}>
          Discard
        </Button>
      </div>
    </div>
  );
}
