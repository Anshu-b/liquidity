/**
 * @module
 * Live demo controller.
 *
 * Talks to the route handlers. The screen model comes from
 * `buildLiveScreenModel`. When the session route fails, the caller falls back
 * to the fixture reducer.
 */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cents, PROVIDER_NAMES } from "@/lib/contracts";
import type {
  DemoPersonaId,
  FundingAction,
  ProviderHealth,
  ProviderName,
  RecoveryStatusResponse,
} from "@/lib/contracts";
import {
  ApiClientError,
  askAssistant,
  confirmPolicy,
  createDemoSession,
  createPlan,
  createPolicyDraft,
  deletePolicy,
  fetchProviderStatus,
  fetchRecovery,
  fetchWorkspace,
  injectScenario,
  postWorkAction,
  startRecovery,
  type LiveSubscription,
} from "@/lib/api/client";
import { creaoPollDelayMs } from "@/lib/api/recoveryPoll";
import { subscribeWorkspace } from "@/lib/api/live";
import type { LiveChrome } from "@/components/demo/state/types";
import type { DemoAction } from "@/components/demo/state/types";
import { buildLiveScreenModel, type PersonaBundle } from "@/components/demo/view-model/fromEngine";
import { PRESENTER_STEPS, type PresenterCue } from "@/components/demo/presenter/script";
import { humanizeEngineText, policyErrorCopy } from "@/components/demo/policyCopy";
import { workspaceSnapshotSchema } from "@/lib/contracts";

const ASK_TEXT: Record<string, string> = {
  card: "Can I still make my card payment?",
  stock: "Why not sell stock?",
  late: "What if income arrives eight days late?",
  line: "Why not just use the credit line?",
  heloc: "Why is home equity excluded?",
  drop: "What if markets drop 25%?",
};

const SECTIONS = {
  "1": "autopilot",
  "2": "capital",
  "3": "activity",
  "4": "ask",
} as const;

interface LiveData {
  status: "loading" | "live" | "fixture";
  alex: PersonaBundle | null;
  jordan: PersonaBundle | null;
  chrome: LiveChrome;
  providers: ProviderHealth[];
  previousNetCents: number | null;
  superseded: FundingAction[];
  subscription: LiveSubscription | null;
  /** Latest recovery read. Null until a scenario starts one. */
  recovery: RecoveryStatusResponse | null;
}

let bootPromise: Promise<BootPayload> | null = null;

interface BootPayload {
  alex: PersonaBundle;
  providers: ProviderHealth[];
  subscription: LiveSubscription | null;
  previousNetCents: number;
}

/**
 * Loads the engine-backed demo.
 *
 * @returns A screen model once Alex's plan exists, a null model while loading,
 *   and `status: "fixture"` when the routes cannot be reached.
 * Side effects: session, plan, and audit subscription requests.
 */
export function useLiveDemo(options?: {
  initialPresenter?: boolean;
  /** Opens Jordan once the session is live. Alex stays the default. */
  initialPersona?: DemoPersonaId;
}) {
  const [presenter, setPresenter] = useState(options?.initialPresenter === true);
  const [step, setStep] = useState(0);
  const stepRef = useRef(0);
  const [data, setData] = useState<LiveData>(() => ({
    status: "loading",
    alex: null,
    jordan: null,
    chrome: initialChrome(),
    providers: [],
    previousNetCents: null,
    superseded: [],
    subscription: null,
    recovery: null,
  }));
  const dataRef = useRef(data);
  const recoveryGeneration = useRef(0);
  const openJordan = options?.initialPersona === "jordan";
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  useEffect(() => {
    return () => {
      recoveryGeneration.current += 1;
    };
  }, []);
  const queue = useRef(Promise.resolve());

  const enqueue = useCallback(<T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(task, task);
    queue.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }, []);

  useEffect(() => {
    let cancelled = false;
    bootPromise ??= bootAlex();
    bootPromise
      .then((boot) => {
        if (cancelled) return;
        setData((current) => ({
          ...current,
          status: "live",
          alex: boot.alex,
          providers: boot.providers,
          previousNetCents: boot.previousNetCents,
          subscription: boot.subscription,
        }));
        if (openJordan) void switchPersona("jordan");
      })
      .catch(() => {
        if (!cancelled) setData((current) => ({ ...current, status: "fixture" }));
      });
    return () => {
      cancelled = true;
    };
    // Boot once. `switchPersona` reads refs and opens Jordan only for that mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const live = data.subscription;
    const persona = data.chrome.personaId;
    if (!live?.convexUrl || data.status !== "live") return;
    return subscribeWorkspace({
      url: live.convexUrl,
      sessionId: live.sessionId,
      sessionToken: live.sessionToken,
      onUpdate: (raw) => {
        const snapshot = parseSubscribed(raw);
        if (!snapshot) return;
        setData((current) => {
          const key = persona === "jordan" ? "jordan" : "alex";
          const bundle = current[key];
          if (!bundle) return current;
          return { ...current, [key]: { ...bundle, snapshot } };
        });
      },
    });
  }, [data.subscription, data.chrome.personaId, data.status]);

  useEffect(() => {
    if (!data.chrome.replanPulse) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () =>
        setData((current) => ({
          ...current,
          chrome: { ...current.chrome, replanPulse: false },
        })),
      reduced ? 0 : 700,
    );
    return () => window.clearTimeout(timer);
  }, [data.chrome.replanPulse]);

  const dispatch = useCallback(
    (action: DemoAction) => {
      if (action.type === "set-section") {
        patchChrome({ section: action.section, stressMenuOpen: false });
        return;
      }
      if (action.type === "toggle-stress-menu") {
        setData((current) => ({
          ...current,
          chrome: {
            ...current.chrome,
            stressMenuOpen: !current.chrome.stressMenuOpen,
            helpOpen: false,
          },
        }));
        return;
      }
      if (action.type === "close-stress-menu") {
        patchChrome({ stressMenuOpen: false });
        return;
      }
      if (action.type === "toggle-help") {
        setData((current) => ({
          ...current,
          chrome: { ...current.chrome, helpOpen: !current.chrome.helpOpen, stressMenuOpen: false },
        }));
        return;
      }
      if (action.type === "close-overlays") {
        setData((current) => ({
          ...current,
          chrome: {
            ...current.chrome,
            stressMenuOpen: false,
            helpOpen: false,
            approvalOpen: false,
          },
        }));
        return;
      }
      if (action.type === "open-approval") {
        patchChrome({
          approvalOpen: true,
          stressMenuOpen: false,
          personaId: "alex",
          section: "autopilot",
        });
        return;
      }
      if (action.type === "close-approval") {
        patchChrome({ approvalOpen: false });
        return;
      }
      if (action.type === "finish-replan-pulse") {
        patchChrome({ replanPulse: false });
        return;
      }
      if (action.type === "ask") {
        patchChrome({ askPromptId: action.promptId, section: "ask", askBusy: true });
        void enqueue(() => askLive(action.promptId));
        return;
      }
      if (action.type === "guardrail-ask") {
        void enqueue(() => draftFromText(action.message));
        return;
      }
      if (action.type === "guardrail-holding") {
        void enqueue(() => draftHolding(action.holdingId, action.rule));
        return;
      }
      if (action.type === "guardrail-save") {
        void enqueue(() => saveGuardrail());
        return;
      }
      if (action.type === "guardrail-discard") {
        patchChrome({
          guardrailDraft: null,
          guardrailNotice: "Draft discarded. No restriction changed.",
          guardrailPhase: "idle",
        });
        return;
      }
      if (action.type === "guardrail-remove") {
        void enqueue(() => removeGuardrail(action.policyId));
        return;
      }
      if (action.type === "edit-jordan") {
        setData((current) => ({
          ...current,
          chrome: {
            ...current.chrome,
            personaId: "jordan",
            section: "capital",
            jordan: { ...current.chrome.jordan, ...action.patch, inputsDirty: true },
          },
        }));
        void enqueue(() => recomputeJordan(true));
        return;
      }
      if (action.type === "set-persona") {
        void enqueue(() => switchPersona(action.personaId));
        return;
      }
      if (action.type === "delay-payroll") {
        void enqueue(() => delayPayroll());
        return;
      }
      if (action.type === "unexpected-expense") {
        void enqueue(() => runScenario("emergency_expense"));
        return;
      }
      if (action.type === "reject-transfer" || action.type === "reject-plan") {
        void enqueue(() => rejectCurrent());
        return;
      }
      if (action.type === "approve") {
        void enqueue(() => approveCurrent());
        return;
      }
      if (action.type === "reset") {
        void enqueue(() => resetCurrent());
        return;
      }
      if (action.type === "toggle-market-drop") {
        void enqueue(() => toggleDrop());
      }
    },
    // Handlers close over `dataRef` and `setData`. They stay stable for the keyboard listener.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enqueue],
  );

  useEffect(() => {
    if (data.status !== "live") return;
    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "]") {
        event.preventDefault();
        setPresenter((current) => !current);
        return;
      }
      if (presenter && (event.key === "ArrowRight" || event.key === " ")) {
        if (event.key === " " && event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        advance();
        return;
      }
      if (presenter && event.key === "ArrowLeft") {
        event.preventDefault();
        retreat();
        return;
      }
      const command = commandForKey(event.key.toLowerCase(), dataRef.current.chrome.approvalOpen);
      if (!command) return;
      event.preventDefault();
      dispatch(command);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `advance` and `retreat` read `stepRef` and the stable `dispatch`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.status, dispatch, presenter]);

  const model = useMemo(() => {
    if (data.status !== "live" || !data.alex) return null;
    return buildLiveScreenModel({
      alex: data.alex,
      jordan: data.jordan,
      chrome: data.chrome,
      providers: data.providers,
      auditEvents: data.alex.snapshot.auditEvents,
      previousNetCents: data.previousNetCents,
      superseded: data.superseded,
      store: data.subscription?.convexUrl ? "convex-http" : "memory",
      recovery: data.recovery,
    });
  }, [data]);

  return {
    status: data.status,
    model,
    dispatch,
    presenter,
    step,
    advance,
    retreat,
    closePresenter: () => setPresenter(false),
  };

  function advance() {
    const next = Math.min(stepRef.current + 1, PRESENTER_STEPS.length - 1);
    stepRef.current = next;
    setStep(next);
    runCue(PRESENTER_STEPS[next]?.forward);
  }

  function retreat() {
    const next = Math.max(stepRef.current - 1, 0);
    stepRef.current = next;
    setStep(next);
    const id = PRESENTER_STEPS[next]?.id;
    if (id === "audit") dispatch({ type: "set-section", section: "activity" });
    else if (id === "jordan" || id === "stress" || id === "heloc") {
      dispatch({ type: "set-persona", personaId: "jordan" });
    } else dispatch({ type: "set-section", section: "autopilot" });
  }

  function runCue(cue: PresenterCue | undefined) {
    if (!cue) return;
    const chrome = dataRef.current.chrome;
    if (cue === "delay-payroll") {
      if (!chrome.payrollDelayed) dispatch({ type: "delay-payroll" });
      return;
    }
    if (cue === "open-approval") {
      if (!chrome.approvalOpen) dispatch({ type: "open-approval" });
      return;
    }
    if (cue === "approve") {
      if (chrome.decision !== "approved") dispatch({ type: "approve" });
      return;
    }
    if (cue === "activity") {
      dispatch({ type: "set-section", section: "activity" });
      return;
    }
    if (cue === "jordan") {
      dispatch({ type: "set-persona", personaId: "jordan" });
      return;
    }
    if (cue === "market-drop") {
      if (!chrome.jordan.marketDrop) dispatch({ type: "toggle-market-drop" });
      return;
    }
    dispatch({ type: "set-section", section: "capital" });
  }

  function patchChrome(patch: Partial<LiveChrome>) {
    setData((current) => ({ ...current, chrome: { ...current.chrome, ...patch } }));
  }

  async function switchPersona(personaId: DemoPersonaId) {
    patchChrome({
      personaId,
      section: personaId === "jordan" ? "capital" : "autopilot",
      stressMenuOpen: false,
      approvalOpen: false,
      statusNote: personaId === "jordan" ? "Opening Ishayu's session…" : null,
    });
    if (personaId === "jordan" && !dataRef.current.jordan) {
      const jordan = await loadPersona("jordan", dataRef.current.chrome);
      const session = await createDemoSession("jordan");
      setData((current) => ({
        ...current,
        jordan,
        subscription: session.live ?? current.subscription,
        chrome: {
          ...current.chrome,
          personaId: "jordan",
          section: "capital",
          jordan: {
            ...current.chrome.jordan,
            amountCents: purchaseCents(jordan) ?? current.chrome.jordan.amountCents,
            inputsDirty: false,
          },
          statusNote: null,
        },
      }));
      return;
    }
    const session = await createDemoSession(personaId);
    setData((current) => ({
      ...current,
      subscription: session.live ?? current.subscription,
      chrome: { ...current.chrome, statusNote: null },
    }));
  }

  async function delayPayroll() {
    const current = dataRef.current;
    if (!current.alex || current.chrome.payrollDelayed) {
      patchChrome({ personaId: "alex", section: "autopilot", stressMenuOpen: false });
      return;
    }
    const previous = savingsOf(current.alex);
    const superseded = current.alex.plan.plan.actions.filter(
      (action) => action.kind !== "checking_cash",
    );
    setData((state) => ({
      ...state,
      previousNetCents: state.previousNetCents ?? previous,
      superseded,
      recovery: null,
      chrome: {
        ...state.chrome,
        personaId: "alex",
        section: "autopilot",
        stressMenuOpen: false,
        payrollDelayed: true,
        replanning: true,
        replanPulse: true,
        decision: "pending",
        approvalOpen: false,
        statusNote: "Recomputing the funding plan…",
      },
    }));
    try {
      await createDemoSession("alex");
      const injected = await injectScenario({
        event: "payroll_delayed",
        expectedSnapshotVersion: current.alex.snapshot.snapshotVersion,
      });
      const alex = await planPersona("alex", injected.body.snapshotVersion, 60, 0, undefined);
      setData((state) => ({
        ...state,
        alex,
        subscription: injected.live ?? state.subscription,
        chrome: { ...state.chrome, replanning: false, statusNote: null },
      }));
      watchRecovery(alex);
    } catch (error) {
      const message =
        error instanceof ApiClientError ? error.message : "The replan did not finish.";
      setData((state) => ({
        ...state,
        chrome: {
          ...state.chrome,
          payrollDelayed: false,
          replanning: false,
          statusNote: message,
        },
      }));
    }
  }

  async function runScenario(event: "emergency_expense" | "payroll_delayed") {
    const current = dataRef.current.alex;
    if (!current) return;
    await createDemoSession("alex");
    const injected = await injectScenario({
      event,
      expectedSnapshotVersion: current.snapshot.snapshotVersion,
    });
    const alex = await planPersona("alex", injected.body.snapshotVersion, 60, 0, undefined);
    setData((state) => ({
      ...state,
      alex,
      recovery: null,
      chrome: {
        ...state.chrome,
        personaId: "alex",
        section: "autopilot",
        emergency: event === "emergency_expense" ? true : state.chrome.emergency,
        decision: "pending",
        stressMenuOpen: false,
      },
    }));
    watchRecovery(alex);
  }

  /**
   * Starts one recovery after a scenario and polls it.
   * The initial page load does not call this. A missing work item does nothing.
   *
   * @param bundle - Alex after the replan. The work item must already exist.
   * Side effects: `POST /api/recovery`, then `GET /api/recovery` about every 4.5 seconds.
   *   A 429 doubles the wait up to 20 seconds.
   */
  function watchRecovery(bundle: PersonaBundle) {
    const work =
      bundle.snapshot.workItems.find((item) => item.planId === bundle.plan.plan.id) ??
      bundle.snapshot.workItems[0];
    if (!work) return;
    const generation = recoveryGeneration.current + 1;
    recoveryGeneration.current = generation;
    void followRecovery(work.id, bundle.snapshot.snapshotVersion, generation);
  }

  async function followRecovery(workItemId: string, snapshotVersion: number, generation: number) {
    try {
      const started = await startRecovery({
        workItemId,
        expectedSnapshotVersion: snapshotVersion,
      });
      if (generation !== recoveryGeneration.current) return;
      let streak = 0;
      for (;;) {
        if (generation !== recoveryGeneration.current) return;
        let status: RecoveryStatusResponse;
        try {
          status = await fetchRecovery(started.body.recoveryRunId);
        } catch (error) {
          if (!(error instanceof ApiClientError) || error.status !== 429) return;
          const delay = creaoPollDelayMs({ fallbackReason: "http 429", streak });
          streak = delay.streak;
          await sleep(delay.delayMs);
          continue;
        }
        if (generation !== recoveryGeneration.current) return;
        setData((state) => ({ ...state, recovery: status }));
        if (status.status !== "pending" && status.status !== "running") return;
        const delay = creaoPollDelayMs({ fallbackReason: status.fallbackReason, streak });
        streak = delay.streak;
        await sleep(delay.delayMs);
      }
    } catch {
      return;
    }
  }

  async function approveCurrent() {
    const current = dataRef.current;
    if (!current.alex) return;
    const work = current.alex.snapshot.workItems.find(
      (item) => item.planId === current.alex?.plan.plan.id && item.state === "PROPOSED",
    );
    if (!work) return;
    patchChrome({ statusNote: "Recording the approval…" });
    await createDemoSession("alex");
    await postWorkAction({
      workItemId: work.id,
      action: "approve",
      expectedSnapshotVersion: current.alex.snapshot.snapshotVersion,
      idempotencyKey:
        `approve-${current.alex.plan.plan.id}-sv${current.alex.snapshot.snapshotVersion}`.slice(
          0,
          200,
        ),
    });
    const snapshot = (await fetchWorkspace()).body;
    setData((state) =>
      state.alex
        ? {
            ...state,
            alex: { ...state.alex, snapshot },
            chrome: {
              ...state.chrome,
              decision: "approved",
              approvalOpen: false,
              statusNote: null,
            },
          }
        : state,
    );
  }

  async function rejectCurrent() {
    const current = dataRef.current.alex;
    if (!current) return;
    const work = current.snapshot.workItems.find((item) => item.planId === current.plan.plan.id);
    await createDemoSession("alex");
    if (work && work.state === "PROPOSED") {
      await postWorkAction({
        workItemId: work.id,
        action: "reject",
        expectedSnapshotVersion: current.snapshot.snapshotVersion,
        idempotencyKey: `reject-${work.id}-sv${current.snapshot.snapshotVersion}`.slice(0, 200),
      });
    }
    const snapshot = (await fetchWorkspace()).body;
    setData((state) =>
      state.alex
        ? {
            ...state,
            alex: { ...state.alex, snapshot },
            chrome: {
              ...state.chrome,
              decision: "rejected",
              approvalOpen: false,
              stressMenuOpen: false,
            },
          }
        : state,
    );
  }

  async function resetCurrent() {
    recoveryGeneration.current += 1;
    const persona = dataRef.current.chrome.personaId;
    const session = await createDemoSession(persona, true);
    const bundle = await planPersona(
      persona,
      session.body.snapshotVersion,
      persona === "jordan" ? 60 : 60,
      0,
      undefined,
    );
    setData((state) => ({
      ...state,
      alex: persona === "alex" ? bundle : state.alex,
      jordan: persona === "jordan" ? bundle : state.jordan,
      recovery: persona === "alex" ? null : state.recovery,
      previousNetCents: persona === "alex" ? savingsOf(bundle) : state.previousNetCents,
      superseded: persona === "alex" ? [] : state.superseded,
      subscription: session.live ?? state.subscription,
      chrome: {
        ...state.chrome,
        payrollDelayed: persona === "alex" ? false : state.chrome.payrollDelayed,
        emergency: persona === "alex" ? false : state.chrome.emergency,
        decision: "pending",
        approvalOpen: false,
        stressMenuOpen: false,
        replanPulse: false,
        replanning: false,
        statusNote: null,
        jordan:
          persona === "jordan"
            ? { ...state.chrome.jordan, marketDrop: false, inputsDirty: false }
            : state.chrome.jordan,
        marketDropRecorded: persona === "jordan" ? false : state.chrome.marketDropRecorded,
      },
    }));
  }

  async function toggleDrop() {
    const chrome = dataRef.current.chrome;
    const next = !chrome.jordan.marketDrop;
    setData((state) => ({
      ...state,
      chrome: {
        ...state.chrome,
        personaId: "jordan",
        section: "capital",
        jordan: { ...state.chrome.jordan, marketDrop: next },
        statusNote: next ? "Applying the 25% haircut…" : "Restoring unstressed marks…",
      },
    }));
    await createDemoSession("jordan");
    let version = dataRef.current.jordan?.snapshot.snapshotVersion;
    if (!dataRef.current.jordan) {
      const jordan = await loadPersona("jordan", dataRef.current.chrome);
      version = jordan.snapshot.snapshotVersion;
      setData((state) => ({ ...state, jordan }));
    }
    if (next && !dataRef.current.chrome.marketDropRecorded && version !== undefined) {
      const injected = await injectScenario({
        event: "market_drop_25pct",
        expectedSnapshotVersion: version,
      });
      version = injected.body.snapshotVersion;
      patchChrome({ marketDropRecorded: true });
    }
    if (version === undefined) {
      patchChrome({ statusNote: "Ishayu's session did not open." });
      return;
    }
    const jordan = await planPersona(
      "jordan",
      version,
      dataRef.current.chrome.jordan.horizonDays,
      next ? 0.25 : 0,
      overrideFrom(dataRef.current.chrome),
    );
    setData((state) => ({
      ...state,
      jordan,
      chrome: { ...state.chrome, statusNote: null },
    }));
  }

  async function recomputeJordan(useOverride: boolean) {
    const chrome = dataRef.current.chrome;
    await createDemoSession("jordan");
    const version = dataRef.current.jordan?.snapshot.snapshotVersion;
    if (version === undefined) {
      const jordan = await loadPersona("jordan", chrome);
      setData((state) => ({ ...state, jordan }));
      return;
    }
    const jordan = await planPersona(
      "jordan",
      version,
      chrome.jordan.horizonDays,
      chrome.jordan.marketDrop ? 0.25 : 0,
      useOverride ? overrideFrom(chrome) : undefined,
    );
    setData((state) => ({
      ...state,
      jordan,
      chrome: {
        ...state.chrome,
        statusNote: null,
        jordan: { ...state.chrome.jordan, inputsDirty: false },
      },
    }));
  }

  function activeBundle(): PersonaBundle | null {
    const chrome = dataRef.current.chrome;
    return chrome.personaId === "jordan" ? dataRef.current.jordan : dataRef.current.alex;
  }

  function rememberDraft(
    draft: {
      draftId: string;
      proposedPolicy: { instrumentKey: string; rule: string };
      exactUserText: string;
    },
    personaId?: DemoPersonaId,
  ) {
    const ruleLabel =
      draft.proposedPolicy.rule === "never_sell"
        ? "Never sell"
        : draft.proposedPolicy.rule === "avoid_selling"
          ? "Avoid selling"
          : draft.proposedPolicy.rule === "approval_required"
            ? "Approval required"
            : "Minimum units";
    patchChrome({
      ...(personaId ? { personaId, section: "capital" as const } : {}),
      guardrailDraft: {
        draftId: draft.draftId,
        summary: `${draft.exactUserText} This is a draft until you save it.`,
        instrumentKey: draft.proposedPolicy.instrumentKey,
        ruleLabel,
      },
      guardrailNotice: "Draft only. Choose Save restriction to keep it.",
      guardrailPhase: "idle",
    });
  }

  async function reloadActive(notice: string) {
    const chrome = dataRef.current.chrome;
    const bundle = await loadPersona(chrome.personaId, chrome);
    setData((state) => ({
      ...state,
      [chrome.personaId]: bundle,
      chrome: {
        ...state.chrome,
        guardrailDraft: null,
        guardrailNotice: notice,
        guardrailPhase: "idle",
        statusNote: null,
      },
    }));
  }

  async function draftHolding(holdingId: string, rule: "never_sell" | "avoid_selling") {
    patchChrome({ guardrailPhase: "working", guardrailNotice: "Drafting the restriction." });
    try {
      await createDemoSession("jordan");
      const chrome = dataRef.current.chrome;
      const bundle = dataRef.current.jordan ?? (await loadPersona("jordan", chrome));
      const holding = bundle.snapshot.holdings.find((row) => row.id === holdingId);
      if (!holding) {
        patchChrome({
          guardrailPhase: "error",
          guardrailNotice: "That holding is not in this session. Choose one from the list.",
        });
        return;
      }
      const draft = await createPolicyDraft({
        expectedSnapshotVersion: bundle.snapshot.snapshotVersion,
        intent: "create",
        exactUserText:
          rule === "never_sell" ? `Protect ${holding.symbol}` : `Avoid selling ${holding.symbol}`,
        holdingId: holding.id,
        symbol: holding.symbol,
        instrumentKind: holding.assetKind,
        rule,
        scope: "holding",
        collateralDisposition: rule === "never_sell" ? "exclude" : "separate_approval_required",
      });
      rememberDraft(draft, "jordan");
    } catch (error) {
      patchChrome(guardrailError(error, "The draft was not created."));
    }
  }

  async function draftFromText(message: string) {
    const chrome = dataRef.current.chrome;
    const bundle = activeBundle();
    if (!bundle) {
      patchChrome({
        guardrailPhase: "error",
        guardrailNotice:
          "The session is not ready. Protect and Avoid selling still draft a restriction once it loads.",
      });
      return;
    }
    patchChrome({ guardrailPhase: "working", guardrailNotice: "Drafting the restriction." });
    try {
      await createDemoSession(chrome.personaId);
      const answer = await askAssistant({
        message,
        planId: bundle.plan.plan.id,
        expectedSnapshotVersion: bundle.snapshot.snapshotVersion,
      });
      setData((state) => ({
        ...state,
        chrome: {
          ...state.chrome,
          section: "ask",
          assistant: {
            promptId: "guardrail",
            provenance: answer.provenance === "live" ? "live" : "fixture",
            modelStatus: answer.modelStatus,
            answer: answer.answer,
            evidence: answer.evidenceRefs,
            ...(answer.fallbackReason ? { fallbackReason: answer.fallbackReason } : {}),
          },
          guardrailPhase:
            answer.policyDraft || answer.modelStatus === "completed" ? "idle" : "error",
          guardrailNotice: answer.policyDraft
            ? "Draft only. Choose Save restriction to keep it."
            : answer.modelStatus === "completed"
              ? humanizeEngineText(answer.answer)
              : "Assistant unavailable. Protect and Avoid selling still draft a restriction. Nothing was saved.",
          guardrailDraft: answer.policyDraft
            ? {
                draftId: answer.policyDraft.draftId,
                summary: answer.answer,
                instrumentKey: answer.policyDraft.proposedPolicy.instrumentKey,
                ruleLabel: answer.policyDraft.proposedPolicy.rule.replaceAll("_", " "),
              }
            : (state.chrome.guardrailDraft ?? null),
        },
      }));
    } catch (error) {
      patchChrome(
        guardrailError(
          error,
          "Assistant unavailable. Protect and Avoid selling still draft a restriction. Nothing was saved.",
        ),
      );
    }
  }

  async function saveGuardrail() {
    const draft = dataRef.current.chrome.guardrailDraft;
    const bundle = activeBundle();
    if (!draft || !bundle) return;
    patchChrome({ guardrailPhase: "working", guardrailNotice: "Saving the restriction." });
    try {
      await createDemoSession(dataRef.current.chrome.personaId);
      await confirmPolicy({
        draftId: draft.draftId,
        expectedSnapshotVersion: bundle.snapshot.snapshotVersion,
      });
      await reloadActive("Restriction saved. The plan was recomputed. No trade was placed.");
    } catch (error) {
      patchChrome(guardrailError(error, "The restriction was not saved."));
    }
  }

  async function removeGuardrail(policyId: string) {
    const bundle = dataRef.current.jordan ?? activeBundle();
    if (!bundle) return;
    patchChrome({ guardrailPhase: "working", guardrailNotice: "Removing the restriction." });
    try {
      await createDemoSession("jordan");
      await deletePolicy(policyId, {
        expectedSnapshotVersion: bundle.snapshot.snapshotVersion,
        confirmRemoval: true,
      });
      await reloadActive("Restriction removed. The plan was recomputed.");
    } catch (error) {
      patchChrome(guardrailError(error, "The restriction was not removed."));
    }
  }

  async function askLive(promptId: string) {
    const chrome = dataRef.current.chrome;
    const bundle = chrome.personaId === "jordan" ? dataRef.current.jordan : dataRef.current.alex;
    if (!bundle) return;
    try {
      await createDemoSession(chrome.personaId);
      const answer = await askAssistant({
        message: ASK_TEXT[promptId] ?? promptId,
        planId: bundle.plan.plan.id,
        expectedSnapshotVersion: bundle.snapshot.snapshotVersion,
      });
      setData((state) => ({
        ...state,
        chrome: {
          ...state.chrome,
          askBusy: false,
          assistant: {
            promptId,
            provenance: answer.provenance === "live" ? "live" : "fixture",
            modelStatus: answer.modelStatus,
            answer: answer.answer,
            evidence: answer.evidenceRefs,
            ...(answer.fallbackReason ? { fallbackReason: answer.fallbackReason } : {}),
          },
        },
      }));
    } catch (error) {
      const message =
        error instanceof ApiClientError ? error.message : "The assistant request failed.";
      setData((state) => ({
        ...state,
        chrome: {
          ...state.chrome,
          askBusy: false,
          assistant: {
            promptId,
            provenance: "fixture",
            modelStatus: "unavailable",
            answer: message,
            evidence: [],
            fallbackReason: "The assistant route failed.",
          },
        },
      }));
    }
  }
}

async function bootAlex(): Promise<BootPayload> {
  const session = await createDemoSession("alex");
  const alex = await loadPersona("alex", initialChrome());
  const providers = await health();
  return {
    alex,
    providers,
    subscription: session.live,
    previousNetCents: savingsOf(alex),
  };
}

async function loadPersona(personaId: DemoPersonaId, chrome: LiveChrome): Promise<PersonaBundle> {
  await createDemoSession(personaId);
  const workspace = await fetchWorkspace();
  const ids = workspace.body.obligations
    .filter((row) => row.status !== "paid")
    .map((row) => row.id);
  const stress = personaId === "jordan" && chrome.jordan.marketDrop ? 0.25 : 0;
  const plan = await createPlan(
    {
      obligationIds: ids.length > 0 ? ids : ["missing"],
      horizonDays: personaId === "jordan" ? chrome.jordan.horizonDays : 60,
      expectedSnapshotVersion: workspace.body.snapshotVersion,
    },
    stress,
  );
  const refreshed = await fetchWorkspace();
  return { snapshot: refreshed.body, plan: plan.body };
}

async function planPersona(
  personaId: DemoPersonaId,
  snapshotVersion: number,
  horizonDays: 60 | 180,
  stress: 0 | 0.25,
  override: Parameters<typeof createPlan>[0]["override"],
): Promise<PersonaBundle> {
  await createDemoSession(personaId);
  const workspace = await fetchWorkspace();
  const ids = workspace.body.obligations
    .filter((row) => row.status !== "paid")
    .map((row) => row.id);
  const plan = await createPlan(
    {
      obligationIds: ids,
      horizonDays,
      expectedSnapshotVersion: snapshotVersion,
      ...(override ? { override } : {}),
    },
    stress,
  );
  const refreshed = await fetchWorkspace();
  return { snapshot: refreshed.body, plan: plan.body };
}

function overrideFrom(chrome: LiveChrome): Parameters<typeof createPlan>[0]["override"] {
  return {
    purchaseAmountCents: cents(chrome.jordan.amountCents),
    repaymentMonths: chrome.jordan.repaymentMonths,
    ...(chrome.jordan.keepFloors
      ? {}
      : { checkingFloorCents: cents(0), savingsFloorCents: cents(0) }),
  };
}

async function health(): Promise<ProviderHealth[]> {
  try {
    const status = await fetchProviderStatus();
    return status.providers.flatMap((row) => {
      if (!isProvider(row.name)) return [];
      const health: ProviderHealth = {
        name: row.name,
        status: row.status,
        purpose: row.purpose,
        liveCallVerified: row.status === "connected" && row.provenance === "live",
        ...(row.lastVerifiedAt ? { lastVerifiedAt: row.lastVerifiedAt } : {}),
        provenance: row.provenance === "live" ? "live" : "fixture",
        ...(row.fallbackReason ? { fallbackReason: row.fallbackReason } : {}),
      };
      return [health];
    });
  } catch (error) {
    if (error instanceof ApiClientError) return [];
    return [];
  }
}

function parseSubscribed(raw: unknown) {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const { scenarioEvents: _scenarioEvents, auditChainIntact: _auditChainIntact, ...rest } = record;
  const parsed = workspaceSnapshotSchema.safeParse({ ...rest, requestId: "sub_live_01" });
  return parsed.success ? parsed.data : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function savingsOf(bundle: PersonaBundle): number {
  return bundle.plan.plan.actions
    .filter((action) => action.kind === "savings_transfer")
    .reduce((sum, action) => sum + action.amountCents, 0);
}

function purchaseCents(bundle: PersonaBundle): number | null {
  return bundle.snapshot.obligations.find((row) => row.type === "purchase")?.amountCents ?? null;
}

/**
 * Notice for a failed guardrail call.
 *
 * @param error - The thrown value.
 * @param fallback - Sentence used when the error has no mapped code.
 * @returns An error phase plus a sentence. Known codes replace the raw message.
 * Side effects: none.
 */
function guardrailError(
  error: unknown,
  fallback: string,
): Pick<LiveChrome, "guardrailNotice" | "guardrailPhase"> {
  if (error instanceof ApiClientError) {
    const code = error.body?.error.code;
    const sentence = code ? policyErrorCopy(code) : null;
    return {
      guardrailPhase: "error",
      guardrailNotice: sentence ?? humanizeEngineText(error.message),
    };
  }
  return { guardrailPhase: "error", guardrailNotice: fallback };
}

function initialChrome(): LiveChrome {
  return {
    personaId: "alex",
    section: "autopilot",
    stressMenuOpen: false,
    helpOpen: false,
    approvalOpen: false,
    replanPulse: false,
    payrollDelayed: false,
    replanning: false,
    statusNote: null,
    emergency: false,
    decision: "pending",
    askPromptId: null,
    marketDropRecorded: false,
    assistant: null,
    jordan: {
      marketDrop: false,
      amountCents: 4_000_000,
      horizonDays: 60,
      repaymentMonths: 6,
      keepFloors: true,
      inputsDirty: false,
    },
  };
}

function isProvider(value: string): value is ProviderName {
  return (PROVIDER_NAMES as readonly string[]).includes(value);
}

function commandForKey(key: string, approvalOpen: boolean): DemoAction | null {
  if (key in SECTIONS)
    return { type: "set-section", section: SECTIONS[key as keyof typeof SECTIONS] };
  switch (key) {
    case "a":
      return { type: "set-persona", personaId: "alex" };
    case "b":
      return { type: "set-persona", personaId: "jordan" };
    case "d":
      return { type: "delay-payroll" };
    case "e":
      return { type: "unexpected-expense" };
    case "t":
      return { type: "reject-transfer" };
    case "r":
      return { type: "reset" };
    case "p":
      return approvalOpen ? { type: "close-approval" } : { type: "open-approval" };
    case "?":
      return { type: "toggle-help" };
    case "escape":
      return { type: "close-overlays" };
    default:
      return null;
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}
