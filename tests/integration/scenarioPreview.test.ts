/**
 * Read-only preview through the memory gateway.
 * T06 and T07: reset and session isolation. No provider is called.
 */
import { describe, expect, it } from "vitest";
import { previewSession, takePreviewSlot } from "@/app/api/_lib/scenarioPreview";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";
import { RouteFailure } from "@/app/api/_lib/http";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";

async function open(gateway: ConvexGateway, persona: "alex" | "jordan"): Promise<GatewaySession> {
  const created = await gateway.createSession(persona);
  if (!created.ok) throw new Error(created.message);
  return { sessionId: created.sessionId, sessionToken: created.sessionToken };
}

describe("scenario preview session", () => {
  it("T06 reset restores the seed and a preview does not bump the version", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await open(gateway, "alex");
    const before = await gateway.getWorkspace(session);
    const preview = await previewSession(
      gateway,
      session,
      {
        expectedSnapshotVersion: before.snapshot.snapshotVersion,
        clientNonce: "lab-1",
        clampProfile: "alex_lab",
        changes: [{ type: "payroll_delay", days: 8 }],
      },
      "req_preview_t06",
    );
    expect(preview.clientNonce).toBe("lab-1");
    expect(preview.snapshotVersion).toBe(before.snapshot.snapshotVersion);
    expect(preview.comparison.hypotheticalRaisedCents).toBe(370_900);
    expect(preview.comparison.baselineRaisedCents).toBe(151_900);
    expect(preview.lanes.baseline).toHaveLength(31);
    expect(preview.strategy.persisted).toBe(false);

    const after = await gateway.getWorkspace(session);
    expect(after.snapshot.snapshotVersion).toBe(before.snapshot.snapshotVersion);
    expect(
      after.snapshot.accounts.find((account) => account.id === "alex-checking")?.balanceCents,
    ).toBe(180_000);
    expect(
      after.snapshot.inflows.find((inflow) => inflow.id === "alex-payroll-oct")?.expectedOn,
    ).toBe("2026-10-30");

    const reset = await gateway.resetSession(session, after.snapshot.snapshotVersion);
    if (!reset.ok) throw new Error(reset.message);
    const restored = await gateway.getWorkspace(session);
    expect(restored.snapshot.snapshotVersion).toBeGreaterThan(before.snapshot.snapshotVersion);
    expect(
      restored.snapshot.accounts.find((account) => account.id === "alex-checking")?.balanceCents,
    ).toBe(180_000);
    const again = await previewSession(
      gateway,
      session,
      {
        expectedSnapshotVersion: restored.snapshot.snapshotVersion,
        clientNonce: "lab-2",
        changes: [],
      },
      "req_preview_t06b",
    );
    expect(again.comparison.baselineRaisedCents).toBe(151_900);
  });

  it("T07 keeps two sessions apart", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const alex = await open(gateway, "alex");
    const jordan = await open(gateway, "jordan");
    const alexBefore = await gateway.getWorkspace(alex);
    const jordanBefore = await gateway.getWorkspace(jordan);
    await previewSession(
      gateway,
      alex,
      {
        expectedSnapshotVersion: alexBefore.snapshot.snapshotVersion,
        clientNonce: "alex-only",
        changes: [
          { type: "expense", amountCents: 50_000, dueOn: "2026-10-28", title: "Draft bill" },
        ],
      },
      "req_preview_t07",
    );
    const alexAfter = await gateway.getWorkspace(alex);
    const jordanAfter = await gateway.getWorkspace(jordan);
    expect(alexAfter.snapshot.snapshotVersion).toBe(alexBefore.snapshot.snapshotVersion);
    expect(jordanAfter.snapshot.snapshotVersion).toBe(jordanBefore.snapshot.snapshotVersion);
    expect(jordanAfter.snapshot.accounts).toEqual(jordanBefore.snapshot.accounts);
    expect(jordanAfter.snapshot.obligations).toEqual(jordanBefore.snapshot.obligations);
    expect(alexAfter.snapshot.obligations).toEqual(alexBefore.snapshot.obligations);
  });

  it("rejects a stale version, a negative amount, and a date outside the horizon", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await open(gateway, "alex");
    const workspace = await gateway.getWorkspace(session);
    await expect(
      previewSession(
        gateway,
        session,
        {
          expectedSnapshotVersion: workspace.snapshot.snapshotVersion + 5,
          clientNonce: "stale",
          changes: [],
        },
        "req_preview_stale",
      ),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
    await expect(
      previewSession(
        gateway,
        session,
        {
          expectedSnapshotVersion: workspace.snapshot.snapshotVersion,
          clientNonce: "bad",
          changes: [{ type: "expense", amountCents: -50, dueOn: "2026-10-28" }],
        },
        "req_preview_bad",
      ),
    ).rejects.toBeInstanceOf(RouteFailure);
    await expect(
      previewSession(
        gateway,
        session,
        {
          expectedSnapshotVersion: workspace.snapshot.snapshotVersion,
          clientNonce: "late",
          previewHorizonDays: 30,
          changes: [{ type: "expense", amountCents: 100, dueOn: "2026-12-20" }],
        },
        "req_preview_late",
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});

describe("preview slot", () => {
  it("allows thirty calls in a window and then stops", () => {
    const first = takePreviewSlot([], 1_000);
    expect(first.allowed).toBe(true);
    let stamps = first.stamps;
    for (let count = 0; count < 29; count += 1) {
      const next = takePreviewSlot(stamps, 1_000 + count);
      expect(next.allowed).toBe(true);
      stamps = next.stamps;
    }
    expect(takePreviewSlot(stamps, 1_500).allowed).toBe(false);
    expect(takePreviewSlot(stamps, 20_000).allowed).toBe(true);
  });
});
