/**
 * @module
 * CREAO chip and the safe-to-spend gap.
 * Pending is never styled as a completed run.
 */
import { CountUpMoney, ThinkingTrail } from "@/components/motion";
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
          <CountUpMoney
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
          <Badge tone={autopilot.creao.pending ? "risk" : "neutral"}>
            {autopilot.creao.pending ? "Pending · not configured" : "Idle"}
          </Badge>
        </div>
        <h3 className="mt-2 text-sm font-semibold text-ink">{autopilot.creao.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">{autopilot.creao.body}</p>
        <ThinkingTrail
          active={autopilot.creao.pending}
          label="CREAO investigating"
          steps={[
            "The broken plan is on screen",
            "No CREAO request was sent",
            "Approval does not wait on this chip",
          ]}
        />
      </section>
    </div>
  );
}
