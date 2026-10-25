/**
 * @module
 * Convex HTTP gateway.
 *
 * Uses `ConvexHttpClient` against `NEXT_PUBLIC_CONVEX_URL`. The deploy key is
 * not read. Queries and mutations send the session token; Convex hashes it.
 */
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
import {
  activitySourcesSchema,
  assetPolicyDraftSchema,
  assetPolicySchema,
  auditEventSchema,
  fundingActionSchema,
  storedRecoveryResultSchema,
  type AuditEvent,
  type DemoPersonaId,
  type FundingAction,
} from "@/lib/contracts";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";
import { asDenial, rethrowGateway, toStoredPlan } from "@/app/api/_lib/convexArgs";
import { parseGatewayWorkspace } from "@/app/api/_lib/parseWorkspace";

/**
 * True when the deployment exports the session functions.
 *
 * @param url - Deployment URL. Not a key.
 * @returns False only when Convex answers that the public function is missing.
 *   A rejected token still returns true, because the function ran.
 * Side effects: one query with a dummy token. It does not create a session.
 */
export async function deploymentHasFunctions(url: string): Promise<boolean> {
  const client = new ConvexHttpClient(url);
  try {
    await client.query(anyApi.sessions.readDemoSession, {
      sessionId: "probe",
      sessionToken: "0".repeat(64),
    });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("Could not find public function")) return false;
    return true;
  }
}

/**
 * Gateway over `ConvexHttpClient`.
 *
 * @param url - `NEXT_PUBLIC_CONVEX_URL`.
 * @returns A gateway whose `mode` is `convex-http`.
 * Side effects: none until a method is called.
 */
export function createHttpGateway(url: string): ConvexGateway {
  const client = new ConvexHttpClient(url);
  return {
    mode: "convex-http",
    convexUrl: url,

    async createSession(personaId: DemoPersonaId) {
      try {
        const result: unknown = await client.mutation(anyApi.sessions.createDemoSession, {
          personaId,
        });
        return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["createSession"]>>;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async readSession(session: GatewaySession) {
      try {
        return (await client.query(anyApi.sessions.readDemoSession, session)) as Awaited<
          ReturnType<ConvexGateway["readSession"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async resetSession(session, expectedSnapshotVersion) {
      try {
        const result: unknown = await client.mutation(anyApi.sessions.resetDemoSession, {
          ...session,
          expectedSnapshotVersion,
        });
        return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["resetSession"]>>;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async getWorkspace(session) {
      try {
        const raw: unknown = await client.query(anyApi.workspace.getWorkspaceSnapshot, session);
        return parseGatewayWorkspace(raw);
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async injectScenario(session, expectedSnapshotVersion, event) {
      try {
        const result: unknown = await client.mutation(anyApi.scenarios.injectScenarioEvent, {
          ...session,
          expectedSnapshotVersion,
          event,
        });
        return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["injectScenario"]>>;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async storePlan(session, expectedSnapshotVersion, plan, forecast, candidates) {
      try {
        const result: unknown = await client.mutation(anyApi.plans.storeFundingPlan, {
          ...session,
          expectedSnapshotVersion,
          plan: toStoredPlan(plan, forecast),
          candidates: candidates.map((candidate) => toStoredPlan(candidate, [])),
        });
        return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["storePlan"]>>;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async createWorkItem(session, expectedSnapshotVersion, title, obligationIds, planId) {
      try {
        const result: unknown = await client.mutation(anyApi.actions.createWorkItem, {
          ...session,
          expectedSnapshotVersion,
          title,
          obligationIds,
          planId,
        });
        return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["createWorkItem"]>>;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async transitionWorkItem(session, input) {
      try {
        const result: unknown = await client.mutation(anyApi.actions.transitionWorkItem, {
          ...session,
          ...input,
        });
        return (asDenial(result) ?? result) as Awaited<
          ReturnType<ConvexGateway["transitionWorkItem"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async appendNote(session, input) {
      try {
        const result: unknown = await client.mutation(anyApi.audit.appendAuditEvent, {
          ...session,
          ...input,
        });
        return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["appendNote"]>>;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async listAudit(session) {
      try {
        const raw = (await client.query(anyApi.audit.listAuditEvents, session)) as {
          events: unknown;
          chainIntact: boolean;
        };
        return {
          events: auditEventSchema.array().parse(raw.events) as AuditEvent[],
          chainIntact: raw.chainIntact,
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async listActivitySources(session) {
      try {
        const raw: unknown = await client.query(anyApi.activity.listActivitySources, session);
        return activitySourcesSchema.parse(raw);
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async startProviderRun(session, input) {
      try {
        const result: unknown = await client.mutation(anyApi.providers.startProviderRun, {
          ...session,
          ...input,
        });
        return (asDenial(result) ?? result) as Awaited<
          ReturnType<ConvexGateway["startProviderRun"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async finishProviderRun(session, input) {
      try {
        const result: unknown = await client.mutation(anyApi.providers.finishProviderRun, {
          ...session,
          ...input,
        });
        return (asDenial(result) ?? result) as Awaited<
          ReturnType<ConvexGateway["finishProviderRun"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async listAssetPolicies(session) {
      try {
        const result: unknown = await client.query(anyApi.assetPolicies.listAssetPolicies, session);
        const denial = asDenial(result);
        if (denial) return denial;
        const row = result as { policies: unknown; snapshotVersion: number };
        return {
          ok: true as const,
          policies: assetPolicySchema.array().parse(row.policies),
          snapshotVersion: row.snapshotVersion,
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async createAssetPolicyDraft(session, input) {
      try {
        const result: unknown = await client.mutation(anyApi.assetPolicies.createAssetPolicyDraft, {
          ...session,
          ...input,
        });
        const denial = asDenial(result);
        if (denial) return denial;
        const row = result as { draft: unknown; auditEventId: string };
        return {
          ok: true as const,
          draft: assetPolicyDraftSchema.parse(row.draft),
          auditEventId: row.auditEventId,
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async confirmAssetPolicyDraft(session, input) {
      try {
        const result: unknown = await client.mutation(
          anyApi.assetPolicies.confirmAssetPolicyDraft,
          { ...session, ...input },
        );
        const denial = asDenial(result);
        if (denial) return denial;
        const row = result as {
          policy: unknown;
          snapshotVersion: number;
          invalidatedPlanIds: string[];
          auditEventId: string;
          idempotentReplay: boolean;
        };
        return {
          ok: true as const,
          policy: assetPolicySchema.parse(row.policy),
          snapshotVersion: row.snapshotVersion,
          invalidatedPlanIds: row.invalidatedPlanIds,
          auditEventId: row.auditEventId,
          idempotentReplay: row.idempotentReplay,
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async patchAssetPolicy(session, input) {
      try {
        const result: unknown = await client.mutation(anyApi.assetPolicies.patchAssetPolicy, {
          ...session,
          policyId: input.policyId,
          expectedSnapshotVersion: input.expectedSnapshotVersion,
          confirmRelaxation: input.confirmRelaxation,
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
          ...(input.rule !== undefined ? { rule: input.rule } : {}),
          ...(input.minUnitsHeld !== undefined ? { minUnitsHeld: input.minUnitsHeld } : {}),
          ...(input.collateralDisposition !== undefined
            ? { collateralDisposition: input.collateralDisposition }
            : {}),
        });
        const denial = asDenial(result);
        if (denial) return denial;
        const row = result as {
          policy: unknown;
          snapshotVersion: number;
          invalidatedPlanIds: string[];
          auditEventId: string;
          idempotentReplay: boolean;
        };
        return {
          ok: true as const,
          policy: assetPolicySchema.parse(row.policy),
          snapshotVersion: row.snapshotVersion,
          invalidatedPlanIds: row.invalidatedPlanIds,
          auditEventId: row.auditEventId,
          idempotentReplay: row.idempotentReplay,
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async deleteAssetPolicy(session, input) {
      try {
        const result: unknown = await client.mutation(anyApi.assetPolicies.deleteAssetPolicy, {
          ...session,
          ...input,
        });
        const denial = asDenial(result);
        if (denial) return denial;
        const row = result as {
          policy: unknown;
          snapshotVersion: number;
          invalidatedPlanIds: string[];
          auditEventId: string;
          idempotentReplay: boolean;
        };
        return {
          ok: true as const,
          policy: assetPolicySchema.parse(row.policy),
          snapshotVersion: row.snapshotVersion,
          invalidatedPlanIds: row.invalidatedPlanIds,
          auditEventId: row.auditEventId,
          idempotentReplay: row.idempotentReplay,
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async readStoredPlan(session, planId) {
      try {
        const result: unknown = await client.query(anyApi.assetPolicies.readStoredPlan, {
          ...session,
          planId,
        });
        const denial = asDenial(result);
        if (denial) return denial;
        const row = result as { actions: unknown };
        return {
          ok: true as const,
          actions:
            row.actions === null
              ? null
              : (fundingActionSchema.array().parse(row.actions) as FundingAction[]),
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async recordSaleDenial(session, input) {
      try {
        const result: unknown = await client.mutation(anyApi.assetPolicies.recordSaleDenial, {
          ...session,
          ...input,
        });
        return (asDenial(result) ?? result) as Awaited<
          ReturnType<ConvexGateway["recordSaleDenial"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async readRecoveryResult(session, recoveryRunId) {
      try {
        const result: unknown = await client.query(anyApi.providers.readRecoveryResult, {
          ...session,
          recoveryRunId,
        });
        const denial = asDenial(result);
        if (denial) return denial;
        const row = result as { result: unknown };
        return {
          ok: true as const,
          result: row.result === null ? null : storedRecoveryResultSchema.parse(row.result),
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async saveRecoveryResult(session, result) {
      try {
        const saved: unknown = await client.mutation(anyApi.providers.saveRecoveryResult, {
          ...session,
          ...result,
        });
        return (asDenial(saved) ?? saved) as Awaited<
          ReturnType<ConvexGateway["saveRecoveryResult"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async startExtensionPairing(session) {
      try {
        const result: unknown = await client.mutation(
          anyApi.extension.startExtensionPairing,
          session,
        );
        return (asDenial(result) ?? result) as Awaited<
          ReturnType<ConvexGateway["startExtensionPairing"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async completeExtensionPairing(input) {
      try {
        const result: unknown = await client.mutation(
          anyApi.extension.completeExtensionPairing,
          input,
        );
        return (asDenial(result) ?? result) as Awaited<
          ReturnType<ConvexGateway["completeExtensionPairing"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async readExtensionCapability(input) {
      try {
        const result: unknown = await client.query(anyApi.extension.readExtensionCapability, input);
        return (asDenial(result) ?? result) as Awaited<
          ReturnType<ConvexGateway["readExtensionCapability"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async readPurchaseImpactWorkspace(input) {
      try {
        const result: unknown = await client.query(
          anyApi.extension.readPurchaseImpactWorkspace,
          input,
        );
        const denial = asDenial(result);
        if (denial) return denial;
        const row = result as { workspace: unknown };
        return { ok: true as const, workspace: parseGatewayWorkspace(row.workspace) };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async revokeExtensionCapability(input) {
      try {
        const result: unknown = await client.mutation(
          anyApi.extension.revokeExtensionCapability,
          input,
        );
        return (asDenial(result) ?? result) as Awaited<
          ReturnType<ConvexGateway["revokeExtensionCapability"]>
        >;
      } catch (error) {
        rethrowGateway(error);
      }
    },
  };
}
