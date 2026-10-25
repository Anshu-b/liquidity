/**
 * @module
 * In-process Convex gateway.
 *
 * Runs the same modules `convex/` exports, through `convex-test`. No network
 * and no deploy key. The Next server uses one instance when the configured
 * deployment does not export the functions. Tests pass `isolated: true`.
 */
import { defineTestApp } from "convex-test";
import schema from "@/convex/schema";
import * as actions from "@/convex/actions";
import * as activity from "@/convex/activity";
import * as extension from "@/convex/extension";
import * as assetPolicies from "@/convex/assetPolicies";
import * as audit from "@/convex/audit";
import * as personas from "@/convex/personas";
import * as plans from "@/convex/plans";
import * as providers from "@/convex/providers";
import * as scenarios from "@/convex/scenarios";
import * as sessions from "@/convex/sessions";
import * as workspace from "@/convex/workspace";
import type { AuditEvent, DemoPersonaId, FundingAction } from "@/lib/contracts";
import {
  activitySourcesSchema,
  assetPolicyDraftSchema,
  assetPolicySchema,
  auditEventSchema,
  fundingActionSchema,
  storedRecoveryResultSchema,
} from "@/lib/contracts";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";
import { asDenial, rethrowGateway, toStoredPlan } from "@/app/api/_lib/convexArgs";
import { parseGatewayWorkspace } from "@/app/api/_lib/parseWorkspace";

const { api, createTest } = defineTestApp({ schema }).defineModules({
  actions,
  activity,
  extension,
  assetPolicies,
  audit,
  personas,
  plans,
  providers,
  scenarios,
  sessions,
  workspace,
});

type TestClient = ReturnType<typeof createTest>;

const MEMORY_KEY = "__liquidityMemoryConvex";

function sharedClient(): TestClient {
  const holder = globalThis as unknown as Record<string, TestClient | undefined>;
  const existing = holder[MEMORY_KEY];
  if (existing) return existing;
  const created = createTest();
  holder[MEMORY_KEY] = created;
  return created;
}

/**
 * Drops the shared in-memory backend.
 *
 * @returns Nothing.
 * Side effects: the next shared gateway starts empty. Callers that already hold
 *   the old client keep it until `discardProcessGateway` makes the process build a new one.
 */
export function discardSharedMemory(): void {
  const holder = globalThis as unknown as Record<string, TestClient | undefined>;
  delete holder[MEMORY_KEY];
}

/**
 * Builds a gateway over `convex-test`.
 *
 * @param options.isolated - When true, the data is a fresh backend. The server
 *   singleton is used when this is omitted or false.
 * @returns A gateway whose `mode` is `memory`.
 * Side effects: the shared instance keeps rows until the process exits.
 */
export function createMemoryGateway(options?: { isolated?: boolean }): ConvexGateway {
  const client = options?.isolated ? createTest() : sharedClient();
  return bindMemory(client);
}

function bindMemory(client: TestClient): ConvexGateway {
  return {
    mode: "memory",
    convexUrl: null,

    async createSession(personaId: DemoPersonaId) {
      const result: unknown = await client.mutation(api.sessions.createDemoSession, { personaId });
      const denial = asDenial(result);
      if (denial) return denial;
      return result as Awaited<ReturnType<ConvexGateway["createSession"]>>;
    },

    async readSession(session: GatewaySession) {
      try {
        return await client.query(api.sessions.readDemoSession, session);
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async resetSession(session, expectedSnapshotVersion) {
      const result: unknown = await client.mutation(api.sessions.resetDemoSession, {
        ...session,
        expectedSnapshotVersion,
      });
      return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["resetSession"]>>;
    },

    async getWorkspace(session) {
      try {
        const raw: unknown = await client.query(api.workspace.getWorkspaceSnapshot, session);
        return parseGatewayWorkspace(raw);
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async injectScenario(session, expectedSnapshotVersion, event) {
      const result: unknown = await client.mutation(api.scenarios.injectScenarioEvent, {
        ...session,
        expectedSnapshotVersion,
        event,
      });
      return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["injectScenario"]>>;
    },

    async storePlan(session, expectedSnapshotVersion, plan, forecast, candidates) {
      const result: unknown = await client.mutation(api.plans.storeFundingPlan, {
        ...session,
        expectedSnapshotVersion,
        plan: toStoredPlan(plan, forecast),
        candidates: candidates.map((candidate) => toStoredPlan(candidate, [])),
      });
      return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["storePlan"]>>;
    },

    async createWorkItem(session, expectedSnapshotVersion, title, obligationIds, planId) {
      const result: unknown = await client.mutation(api.actions.createWorkItem, {
        ...session,
        expectedSnapshotVersion,
        title,
        obligationIds,
        planId,
      });
      return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["createWorkItem"]>>;
    },

    async transitionWorkItem(session, input) {
      const result: unknown = await client.mutation(api.actions.transitionWorkItem, {
        ...session,
        ...input,
      });
      return (asDenial(result) ?? result) as Awaited<
        ReturnType<ConvexGateway["transitionWorkItem"]>
      >;
    },

    async appendNote(session, input) {
      const result: unknown = await client.mutation(api.audit.appendAuditEvent, {
        ...session,
        ...input,
      });
      return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["appendNote"]>>;
    },

    async listAudit(session) {
      try {
        const raw: unknown = await client.query(api.audit.listAuditEvents, session);
        const parsed = raw as { events: unknown; chainIntact: boolean };
        return {
          events: auditEventSchema.array().parse(parsed.events) as AuditEvent[],
          chainIntact: parsed.chainIntact,
        };
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async listActivitySources(session) {
      try {
        const raw: unknown = await client.query(api.activity.listActivitySources, session);
        return activitySourcesSchema.parse(raw);
      } catch (error) {
        rethrowGateway(error);
      }
    },

    async startProviderRun(session, input) {
      const result: unknown = await client.mutation(api.providers.startProviderRun, {
        ...session,
        ...input,
      });
      return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["startProviderRun"]>>;
    },

    async finishProviderRun(session, input) {
      const result: unknown = await client.mutation(api.providers.finishProviderRun, {
        ...session,
        ...input,
      });
      return (asDenial(result) ?? result) as Awaited<
        ReturnType<ConvexGateway["finishProviderRun"]>
      >;
    },

    async listAssetPolicies(session) {
      try {
        const result: unknown = await client.query(api.assetPolicies.listAssetPolicies, session);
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
      const result: unknown = await client.mutation(api.assetPolicies.createAssetPolicyDraft, {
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
    },

    async confirmAssetPolicyDraft(session, input) {
      const result: unknown = await client.mutation(api.assetPolicies.confirmAssetPolicyDraft, {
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
    },

    async patchAssetPolicy(session, input) {
      const result: unknown = await client.mutation(api.assetPolicies.patchAssetPolicy, {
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
    },

    async deleteAssetPolicy(session, input) {
      const result: unknown = await client.mutation(api.assetPolicies.deleteAssetPolicy, {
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
    },

    async readStoredPlan(session, planId) {
      try {
        const result: unknown = await client.query(api.assetPolicies.readStoredPlan, {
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
      const result: unknown = await client.mutation(api.assetPolicies.recordSaleDenial, {
        ...session,
        ...input,
      });
      return (asDenial(result) ?? result) as Awaited<ReturnType<ConvexGateway["recordSaleDenial"]>>;
    },

    async readRecoveryResult(session, recoveryRunId) {
      try {
        const result: unknown = await client.query(api.providers.readRecoveryResult, {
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
      const saved: unknown = await client.mutation(api.providers.saveRecoveryResult, {
        ...session,
        ...result,
      });
      return (asDenial(saved) ?? saved) as Awaited<ReturnType<ConvexGateway["saveRecoveryResult"]>>;
    },

    async startExtensionPairing(session) {
      const result: unknown = await client.mutation(api.extension.startExtensionPairing, session);
      return (asDenial(result) ?? result) as Awaited<
        ReturnType<ConvexGateway["startExtensionPairing"]>
      >;
    },

    async completeExtensionPairing(input) {
      const result: unknown = await client.mutation(api.extension.completeExtensionPairing, input);
      return (asDenial(result) ?? result) as Awaited<
        ReturnType<ConvexGateway["completeExtensionPairing"]>
      >;
    },

    async readExtensionCapability(input) {
      try {
        const result: unknown = await client.query(api.extension.readExtensionCapability, input);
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
          api.extension.readPurchaseImpactWorkspace,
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
      const result: unknown = await client.mutation(api.extension.revokeExtensionCapability, input);
      return (asDenial(result) ?? result) as Awaited<
        ReturnType<ConvexGateway["revokeExtensionCapability"]>
      >;
    },
  };
}
