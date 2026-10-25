/**
 * @module
 * Explicit confirmation for a restriction draft.
 * Saving is a button. Chat text never confirms by itself.
 */
"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui";
import type { GuardrailDraftModel } from "@/components/demo/view-model/types";

/**
 * Save or discard a draft.
 *
 * @param props.draft - The unconfirmed proposal.
 * @param props.busy - True while a save is in flight. Both buttons stay disabled.
 * @param props.onSave - Persists it. The caller sends the draft id.
 * @param props.onDiscard - Clears the draft locally. The restriction is unchanged.
 * @returns The confirmation card. Focus moves to the card. Escape discards it.
 * Side effects: focuses the card when the draft id changes.
 */
export function PolicyConfirmation({
  draft,
  busy = false,
  onSave,
  onDiscard,
}: {
  draft: GuardrailDraftModel;
  busy?: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const regionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    regionRef.current?.focus();
  }, [draft.draftId]);

  return (
    <div
      ref={regionRef}
      className="rounded-xl border border-forest bg-mint/30 p-4 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      role="region"
      aria-label="Confirm restriction"
      aria-describedby="policy-draft-summary"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) onDiscard();
      }}
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        Draft, not saved
      </p>
      <p id="policy-draft-summary" className="mt-2 text-sm text-ink">
        {draft.summary}
      </p>
      <p className="mt-1 font-mono text-xs text-muted">
        {draft.ruleLabel} · {draft.instrumentKey}
      </p>
      <p className="mt-2 text-sm text-muted">
        Save restriction keeps the rule. Discard leaves the saved rules unchanged. Nothing here
        places a trade.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" onClick={onSave} disabled={busy}>
          Save restriction
        </Button>
        <Button type="button" variant="secondary" onClick={onDiscard} disabled={busy}>
          Discard
        </Button>
      </div>
    </div>
  );
}
