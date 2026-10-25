/**
 * @module
 * Ask about this plan. Closed, it is one button. Open, it is a right-side drawer.
 * The server recomputes the plan. This component does not invent an answer.
 */
"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ADVICE_NOTE, UNAVAILABLE_ANSWER } from "@/lib/planChat/messages";

/** Three chips per demo. The strings are the questions that get sent. */
export const PLAN_CHAT_SUGGESTIONS = {
  jeronimo: ["Why not sell NVIDIA?", "What does a price drop change?", "What fees are included?"],
  ishayu: ["Why not sell the stocks?", "What does the 25% drop change?", "What fees are included?"],
  custom: ["Why this recommendation?", "What does the 25% drop change?", "What fees are included?"],
} as const;

/** Knobs the route recomputes. Dollar totals are not accepted. */
export type PlanChatContext =
  | {
      screen: "jeronimo";
      /** Stage on screen. The server quotes that stage's plan. */
      stage?: "reveal" | "stress" | "explain";
      purchaseAmountCents?: number;
      paycheckDate?: string;
      protectNvda?: boolean;
      marketShock?: number;
      reserveFloorCents?: number;
      checkout?: "card" | "debit";
    }
  | {
      screen: "ishayu";
      protectedSymbols?: string[];
      marketShockPct?: 0 | -25;
      /** When true, the studio ranked again with the securities line excluded. */
      excludeBorrowing?: boolean;
      /** Spec id of the plan on screen. The server ignores an unknown id. */
      selectedSpecId?: string;
    }
  | {
      screen: "custom";
      situation: unknown;
      marketShock?: 0 | 0.25;
    };

interface Turn {
  role: "user" | "assistant";
  content: string;
  keep: boolean;
}

/**
 * Collapsible plan chat.
 *
 * @param props.context - Screen knobs. The server ignores any balance a caller might add.
 * @param props.suggestions - Three short questions for this demo.
 * @returns A fixed control. Closed, it is one button. Open, a backdrop and a right-side drawer.
 * Side effects: `POST /api/plan-chat` when a question is sent.
 */
export function PlanChat({
  context,
  suggestions,
}: {
  context: PlanChatContext;
  suggestions: readonly [string, string, string];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);
  const mounted = useSyncExternalStore(subscribeReady, clientReady, serverPending);
  const panelId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const contextKey = JSON.stringify(context);
  const [seenKey, setSeenKey] = useState(contextKey);
  if (contextKey !== seenKey) {
    setSeenKey(contextKey);
    setTurns([]);
  }

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const thread = threadRef.current;
    if (!open || !thread) return;
    thread.scrollTop = thread.scrollHeight;
  }, [open, pending, turns]);

  async function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || pending) return;
    setDraft("");
    setPending(true);
    const history = turns
      .filter((turn) => turn.keep)
      .slice(-6)
      .map(({ role, content }) => ({ role, content }));
    setTurns((current) => [...current, { role: "user", content: trimmed, keep: false }]);
    try {
      const response = await fetch("/api/plan-chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...context, question: trimmed, history }),
      });
      const payload: unknown = await response.json().catch(() => null);
      const answer = readAnswer(response.status, payload);
      const keep = response.ok && chatStatus(payload) === "answered";
      setTurns((current) => {
        const next = [...current];
        const last = next[next.length - 1];
        if (last?.role === "user" && last.content === trimmed) last.keep = keep;
        next.push({ role: "assistant", content: answer, keep });
        return next;
      });
    } catch {
      setTurns((current) => [
        ...current,
        { role: "assistant", content: UNAVAILABLE_ANSWER, keep: false },
      ]);
    } finally {
      setPending(false);
    }
  }

  if (!mounted) return null;

  return createPortal(
    open ? (
      <>
        <button
          type="button"
          data-testid="plan-chat-backdrop"
          aria-label="Close ask about this plan"
          className="fixed inset-0 z-[90] bg-ink/40"
          onClick={() => setOpen(false)}
        />
        <section
          id={panelId}
          data-testid="plan-chat-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Ask about this plan"
          className="fixed inset-y-0 right-0 z-[100] flex w-[24rem] max-w-[100vw] flex-col border-l border-line bg-surface text-ink shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3 border-b border-line px-3 py-2">
            <div>
              <h2 className="text-base font-medium">Ask about this plan</h2>
              <p data-testid="plan-chat-disclaimer" className="text-sm text-ink">
                {ADVICE_NOTE}
              </p>
            </div>
            <button
              type="button"
              className="text-sm font-medium text-ink"
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>
          {turns.length === 0 ? (
            <div className="flex flex-wrap gap-2 px-3 pt-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  data-testid="plan-chat-chip"
                  disabled={pending}
                  className="rounded-full border border-line bg-canvas px-3 py-1 text-left text-sm text-ink disabled:opacity-50"
                  onClick={() => void ask(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : null}
          <div
            ref={threadRef}
            data-testid="plan-chat-thread"
            className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2"
            aria-live="polite"
          >
            {turns.map((turn, index) => (
              <p
                key={`${turn.role}-${index}`}
                data-testid={turn.role === "assistant" ? "plan-chat-answer" : "plan-chat-question"}
                className={`text-base ${turn.role === "user" ? "font-medium" : ""}`}
              >
                {turn.content}
              </p>
            ))}
            {pending ? (
              <p data-testid="plan-chat-pending" className="text-base text-ink">
                Checking this plan…
              </p>
            ) : null}
          </div>
          <form
            className="flex gap-2 border-t border-line p-2"
            onSubmit={(event) => {
              event.preventDefault();
              void ask(draft);
            }}
          >
            <input
              ref={inputRef}
              data-testid="plan-chat-input"
              value={draft}
              maxLength={500}
              autoComplete="off"
              aria-label="Question about this plan"
              placeholder="Ask a question about this plan"
              className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-base text-ink"
              onChange={(event) => setDraft(event.target.value)}
            />
            <button
              type="submit"
              data-testid="plan-chat-send"
              disabled={pending || draft.trim().length === 0}
              className="rounded-xl bg-forest px-3 py-2 text-sm font-medium text-canvas disabled:opacity-50"
            >
              Send
            </button>
          </form>
        </section>
      </>
    ) : (
      <div className="fixed bottom-[66px] right-4 z-50">
        <button
          type="button"
          data-testid="plan-chat-toggle"
          aria-expanded={false}
          aria-controls={panelId}
          className="rounded-full bg-forest px-4 py-2 text-sm font-medium text-canvas"
          onClick={() => setOpen(true)}
        >
          Ask about this plan
        </button>
      </div>
    ),
    document.body,
  );
}

function subscribeReady(): () => void {
  return () => undefined;
}

function clientReady(): boolean {
  return true;
}

function serverPending(): boolean {
  return false;
}

function readAnswer(status: number, payload: unknown): string {
  if (status === 429) return "Too many questions. Wait a moment and try again.";
  if (!isChatPayload(payload)) {
    return status >= 400 ? "That question could not be checked." : UNAVAILABLE_ANSWER;
  }
  return payload.answer;
}

function chatStatus(payload: unknown): string | null {
  if (!isChatPayload(payload)) return null;
  return payload.status;
}

function isChatPayload(payload: unknown): payload is {
  status: "answered" | "refused_scope" | "refused_sensitive" | "unavailable";
  answer: string;
} {
  if (!payload || typeof payload !== "object") return false;
  const record = payload as { status?: unknown; answer?: unknown };
  return (
    (record.status === "answered" ||
      record.status === "refused_scope" ||
      record.status === "refused_sensitive" ||
      record.status === "unavailable") &&
    typeof record.answer === "string" &&
    record.answer.length > 0
  );
}
