/**
 * @module
 * Custom sandbox on `/demo?studio=custom`.
 * The form posts to the funding engine. It does not price a plan itself.
 */
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { DemoModeSwitch } from "@/components/custom-situation/DemoModeSwitch";
import { PLAN_CHAT_SUGGESTIONS, PlanChat } from "@/components/plan-chat/PlanChat";
import { ExtensionConnect } from "@/components/demo/ExtensionConnect";
import { SituationForm } from "@/components/custom-situation/SituationForm";
import { SituationResults } from "@/components/custom-situation/SituationResults";
import {
  CUSTOM_SITUATION_STORAGE_KEY,
  customViewSchema,
  decodeSituation,
  defaultSituation,
  encodeSituation,
  presetSituation,
  situationIssues,
  type CustomSituation,
  type CustomView,
  type FieldIssue,
} from "@/lib/custom/situation";

function subscribeBrowserStore(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function subscribeReady(): () => void {
  return () => {};
}

function clientReady(): boolean {
  return true;
}

function serverPending(): boolean {
  return false;
}

let storedRaw: string | null | undefined;
let storedValue: CustomSituation | null = null;

/** Cached localStorage read. The same text always returns the same object. */
function readStoredSituation(): CustomSituation | null {
  const raw = window.localStorage.getItem(CUSTOM_SITUATION_STORAGE_KEY);
  if (raw === storedRaw) return storedValue;
  storedRaw = raw;
  storedValue = raw ? decodeSituation(raw) : null;
  return storedValue;
}

function noStoredSituation(): CustomSituation | null {
  return null;
}

/**
 * One screen: inputs on the left, the engine's plan on the right.
 *
 * @param props.initial - Situation from the URL, or the defaults.
 * @param props.fromUrl - True when the URL already carried a situation, so storage does not replace it.
 * @returns The fixed sandbox. It locks page scrolling while mounted.
 * Side effects: fetches `/api/custom/analyze`, writes localStorage, and updates the query string.
 */
export function CustomSituation({
  initial,
  fromUrl,
}: {
  initial: CustomSituation;
  fromUrl: boolean;
}) {
  const client = useSyncExternalStore(subscribeReady, clientReady, serverPending);
  const stored = useSyncExternalStore(
    subscribeBrowserStore,
    readStoredSituation,
    noStoredSituation,
  );
  const [situation, setSituation] = useState(initial);
  const [seeded, setSeeded] = useState(fromUrl);
  const [stress, setStress] = useState(false);
  const [view, setView] = useState<CustomView | null>(null);
  const [viewKey, setViewKey] = useState<string | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<FieldIssue[]>([]);
  if (client && !seeded) {
    setSeeded(true);
    if (stored && situationIssues(stored).length === 0) setSituation(stored);
  }
  const ready = fromUrl || seeded;
  const requestKey = `${encodeSituation(situation)}|${stress ? "stress" : "base"}`;
  const invalid = situationIssues(situation).length > 0;
  const issues = serverIssues.length > 0 ? serverIssues : situationIssues(situation);
  const shownView = invalid || viewKey !== requestKey ? null : view;

  useEffect(() => {
    const html = document.documentElement;
    const previousHtml = html.style.overflow;
    const previousBody = document.body.style.overflow;
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const siteFooter = document.querySelector("body > footer");
    const previousFooter = siteFooter instanceof HTMLElement ? siteFooter.style.display : "";
    if (siteFooter instanceof HTMLElement) siteFooter.style.display = "none";
    return () => {
      html.style.overflow = previousHtml;
      document.body.style.overflow = previousBody;
      if (siteFooter instanceof HTMLElement) siteFooter.style.display = previousFooter;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const encoded = encodeSituation(situation);
    window.localStorage.setItem(CUSTOM_SITUATION_STORAGE_KEY, encoded);
    const params = new URLSearchParams(window.location.search);
    if (params.get("situation") === encoded) return;
    params.set("studio", "custom");
    params.set("persona", "judge");
    params.set("situation", encoded);
    window.history.replaceState(null, "", `/demo?${params.toString()}`);
  }, [ready, situation]);

  useEffect(() => {
    if (!ready || invalid) return;
    const controller = new AbortController();
    const key = requestKey;
    const timer = window.setTimeout(() => {
      setPending(true);
      setError(null);
      void fetch("/api/custom/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ situation, marketShock: stress ? 0.25 : 0 }),
        signal: controller.signal,
      })
        .then(async (response) => {
          const payload: unknown = await response.json();
          if (!response.ok) {
            const fields = readFields(payload);
            setServerIssues(fields);
            setError(readError(payload));
            setView(null);
            return;
          }
          const parsed = customViewSchema.safeParse(payload);
          if (!parsed.success) {
            setError("The sandbox could not read that result.");
            setView(null);
            return;
          }
          setServerIssues([]);
          setView(parsed.data);
          setViewKey(key);
        })
        .catch((reason: unknown) => {
          if (reason instanceof DOMException && reason.name === "AbortError") return;
          setError("The sandbox could not reach the funding engine.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setPending(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [ready, invalid, requestKey, situation, stress]);

  function apply(next: CustomSituation) {
    setServerIssues([]);
    setStress(false);
    setError(null);
    setPending(true);
    setSituation(next);
  }

  /** Drops the saved edit, then plans the preset situation. */
  function resetToDefaults() {
    window.localStorage.removeItem(CUSTOM_SITUATION_STORAGE_KEY);
    storedRaw = null;
    storedValue = null;
    apply(defaultSituation());
  }

  return (
    <section
      className="fixed inset-0 z-30 flex flex-col overflow-hidden bg-canvas text-ink"
      data-testid="custom-situation"
      aria-busy={pending}
    >
      <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-2">
        <div className="flex min-w-0 items-center gap-4">
          <div>
            <Link
              href="/"
              data-testid="wordmark"
              className="text-sm uppercase tracking-[0.14em] text-muted"
            >
              Liquidity
            </Link>
            <h2 className="font-serif text-xl leading-tight">Try your own situation</h2>
          </div>
          <Link href="/" data-testid="demo-home" className="text-sm text-ink">
            Home
          </Link>
        </div>
        <DemoModeSwitch current="custom" />
        <div className="flex shrink-0 items-center gap-4">
          <ExtensionConnect screen="custom" />
          <p className="text-sm text-muted">Fictional sandbox</p>
        </div>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[420px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
        <SituationForm
          situation={situation}
          issues={issues}
          onChange={(next) => {
            setServerIssues([]);
            setSituation(next);
          }}
          onPreset={(id) => apply(presetSituation(id))}
          onReset={resetToDefaults}
        />
        <SituationResults
          view={shownView}
          pending={invalid ? false : pending}
          error={invalid ? null : error}
          stress={stress}
          onToggleStress={() => setStress((value) => !value)}
        />
      </div>
      <PlanChat
        context={{
          screen: "custom",
          situation,
          marketShock: stress ? 0.25 : 0,
        }}
        suggestions={PLAN_CHAT_SUGGESTIONS.custom}
      />
    </section>
  );
}

function readError(payload: unknown): string {
  if (payload && typeof payload === "object" && "error" in payload) {
    const message = (payload as { error?: unknown }).error;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return "The sandbox could not finish that plan.";
}

function readFields(payload: unknown): FieldIssue[] {
  if (!payload || typeof payload !== "object" || !("fields" in payload)) return [];
  const fields = (payload as { fields?: unknown }).fields;
  if (!Array.isArray(fields)) return [];
  return fields.flatMap((field) => {
    if (!field || typeof field !== "object") return [];
    const path = "path" in field ? field.path : "";
    const message = "message" in field ? field.message : "";
    if (typeof path !== "string" || typeof message !== "string" || message.length === 0) return [];
    return [{ path, message }];
  });
}
