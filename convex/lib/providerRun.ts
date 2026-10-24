/**
 * @module
 * Rules for finishing a provider-run row.
 * Starting a run always writes `pending`. This module decides a later finish.
 * Convex does not call Claude, CREAO, or Nessie.
 */

/** Status stored on `providerRuns`. */
export type RunStatus = "pending" | "completed" | "failed" | "timed_out";

/** What a finish mutation should do. */
export type FinishDecision =
  { kind: "replay" } | { kind: "deny"; reasonCode: string; message: string } | { kind: "allow" };

/**
 * Decides whether a pending run may move to a terminal status.
 *
 * `completed` requires `externalReference`, or `errorCode === "EMPTY_BODY"`
 * when a real response had no provider id. `failed` and `timed_out` require
 * `errorCode`. A second identical finish is a replay and does not write.
 *
 * @param input - Current row plus the requested finish. References are ids, not bodies.
 * @returns Replay, denial, or allow.
 * Side effects: none.
 */
export function decideProviderFinish(input: {
  currentStatus: RunStatus;
  nextStatus: RunStatus;
  externalReference?: string;
  errorCode?: string;
  storedExternalReference?: string;
  storedErrorCode?: string;
}): FinishDecision {
  if (input.nextStatus === "pending") {
    return {
      kind: "deny",
      reasonCode: "RUN_STILL_PENDING",
      message: "A finish cannot set the run back to pending.",
    };
  }
  if (input.currentStatus !== "pending") {
    const sameStatus = input.currentStatus === input.nextStatus;
    const sameReference = (input.storedExternalReference ?? "") === (input.externalReference ?? "");
    const sameError = (input.storedErrorCode ?? "") === (input.errorCode ?? "");
    if (sameStatus && sameReference && sameError) return { kind: "replay" };
    return {
      kind: "deny",
      reasonCode: "RUN_ALREADY_FINISHED",
      message: "This provider run already finished.",
    };
  }
  if (input.nextStatus === "completed") {
    const emptyBody = input.errorCode === "EMPTY_BODY";
    if (!input.externalReference && !emptyBody) {
      return {
        kind: "deny",
        reasonCode: "COMPLETED_REQUIRES_REFERENCE",
        message: "A completed run needs an external reference or EMPTY_BODY.",
      };
    }
    return { kind: "allow" };
  }
  if (!input.errorCode) {
    return {
      kind: "deny",
      reasonCode: "FAILURE_REQUIRES_ERROR_CODE",
      message: "A failed or timed-out run needs an error code.",
    };
  }
  return { kind: "allow" };
}

/** Providers the demo records. Other schema providers are accepted by the mutation too. */
export const PRIMARY_PROVIDERS = ["claude", "creao", "nessie"] as const;

/** One-sentence purpose shown on the workspace. Not a connection claim. */
export const PROVIDER_PURPOSES: Record<(typeof PRIMARY_PROVIDERS)[number], string> = {
  claude: "Explains a stored plan. Cannot approve, execute, or change a balance.",
  creao: "Proposes a recovery after a plan is invalidated. Cannot write financial state.",
  nessie: "Records a sandbox transfer attempt. A lost response is not marked posted.",
};

/** Health derived only from rows this deployment stored. */
export interface DerivedProviderStatus {
  name: (typeof PRIMARY_PROVIDERS)[number];
  status: "connected" | "not_configured" | "degraded" | "failed";
  purpose: string;
  liveCallVerified: boolean;
  lastVerifiedAt?: string;
}

/**
 * Maps stored runs to a provider status.
 * `connected` and `liveCallVerified` are true only for a `completed` row.
 * No rows means `not_configured`. This function does not contact the provider.
 *
 * @param provider - Claude, CREAO, or Nessie.
 * @param runs - Runs for that provider in this session. Order does not matter.
 * @returns The status the workspace should show.
 * Side effects: none.
 */
export function deriveProviderStatus(
  provider: (typeof PRIMARY_PROVIDERS)[number],
  runs: readonly { status: RunStatus; startedAt: string; finishedAt?: string }[],
): DerivedProviderStatus {
  const purpose = PROVIDER_PURPOSES[provider];
  const latest = [...runs].sort((left, right) => (left.startedAt < right.startedAt ? 1 : -1))[0];
  if (latest === undefined) {
    return { name: provider, status: "not_configured", purpose, liveCallVerified: false };
  }
  if (latest.status === "completed" && latest.finishedAt !== undefined) {
    return {
      name: provider,
      status: "connected",
      purpose,
      liveCallVerified: true,
      lastVerifiedAt: latest.finishedAt,
    };
  }
  if (latest.status === "failed") {
    return {
      name: provider,
      status: "failed",
      purpose,
      liveCallVerified: false,
      lastVerifiedAt: latest.finishedAt,
    };
  }
  return {
    name: provider,
    status: "degraded",
    purpose,
    liveCallVerified: false,
    lastVerifiedAt: latest.finishedAt ?? latest.startedAt,
  };
}
