/**
 * @module
 * CREAO chip and the safe-to-spend gap.
 * Pending is never styled as a completed run.
 */
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { AutopilotModel } from "@/components/demo/view-model/types";
import { Badge } from "@/components/ui";

/**
 * Safe-to-spend and the recovery chip.
 *
 * @param props - Autopilot slice.
 * @returns Two stacked panels.
 * Side effects: none.
 */
export function AgentPanel({ autopilot }: { autopilot: AutopilotModel }) {
  return (
    <div className="flex flex-col gap-3">
      <section className={`${panelClass} p-4 sm:p-5`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-ink">Safe to spend</h3>
          <Badge tone="neutral">Not computed</Badge>
        </div>
        <div className="mt-3">
          <MoneyFigure
            amountCents={autopilot.safeToSpend.amount.amountCents}
            size="lg"
            label="Safe to spend"
          />
        </div>
        <p className="mt-2 text-sm text-muted">{autopilot.safeToSpend.amount.note}</p>
        <p className="mt-2 text-sm text-muted">{autopilot.safeToSpend.detail}</p>
      </section>
      <section className={`${panelClass} p-4 sm:p-5`} aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <p className={eyebrowClass}>Recovery</p>
          <Badge tone={creaoTone(autopilot.creao)}>
            {autopilot.creao.badge ??
              (autopilot.creao.pending ? "Pending · not configured" : "Idle")}
          </Badge>
        </div>
        <h3 className="mt-2 text-sm font-semibold text-ink">{autopilot.creao.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">{autopilot.creao.body}</p>
        <RecoveryFields creao={autopilot.creao} />
      </section>
    </div>
  );
}

/**
 * @param creao - Recovery chip. A live proposal shows the six investigator fields.
 * @returns Tone for the badge. Pending stays the risk color.
 * Side effects: none.
 */
function creaoTone(creao: AutopilotModel["creao"]): "risk" | "positive" | "neutral" {
  if (creao.pending) return "risk";
  if (creao.provenance === "live") return "positive";
  return "neutral";
}

/**
 * @param props.creao - Chip fields. Empty when the run has no proposal yet.
 * @returns The six fields, or nothing when they are absent.
 * Side effects: none.
 */
function RecoveryFields({ creao }: { creao: AutopilotModel["creao"] }) {
  const rows = [
    creao.failureCause ? { label: "Failure", text: creao.failureCause } : null,
    creao.comparison ? { label: "Comparison", text: creao.comparison } : null,
    creao.proposal && creao.proposal !== creao.body
      ? { label: "Proposal", text: creao.proposal }
      : null,
    creao.nextQuestion ? { label: "Next question", text: creao.nextQuestion } : null,
    pickRow(creao),
  ].filter((row) => row !== null);
  if (rows.length === 0 && !creao.evidence && !creao.warnings) return null;
  return (
    <div className="mt-3 flex flex-col gap-2 text-sm text-muted">
      {rows.map((row) => (
        <p key={row.label}>
          <span className="font-medium text-ink">{row.label}. </span>
          {row.text}
        </p>
      ))}
      {creao.evidence && creao.evidence.length > 0 ? (
        <p>
          <span className="font-medium text-ink">Evidence. </span>
          {creao.evidence.join(", ")}
        </p>
      ) : null}
      {creao.warnings?.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
    </div>
  );
}

/**
 * @param creao - Chip fields.
 * @returns The labeled pick. An engine id is never titled as CREAO's.
 * Side effects: none.
 */
function pickRow(creao: AutopilotModel["creao"]): { label: string; text: string } | null {
  if (creao.recommendationSource === "engine" && creao.recommendedCandidateId) {
    return { label: "Engine pick", text: creao.recommendedCandidateId };
  }
  if (creao.recommendationSource === "creao") {
    const id = creao.proposedCandidateId ?? creao.recommendedCandidateId;
    if (id) return { label: "CREAO pick", text: id };
  }
  if (creao.proposedCandidateId && creao.recommendationSource !== "engine") {
    return { label: "CREAO pick", text: creao.proposedCandidateId };
  }
  return null;
}
