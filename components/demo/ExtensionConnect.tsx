/**
 * @module
 * Pairing-code button for the Chrome extension.
 * The code is single-use. This component never receives a bearer token.
 */
"use client";

import { useState } from "react";
import { extensionPairStartResponseSchema } from "@/lib/contracts";

type PairState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "code"; code: string; expiresAt: string; personaId: "alex" | "jordan" }
  | { status: "error"; message: string };

/**
 * Asks the signed-in demo for a pairing code.
 *
 * @returns A button and, after a successful response, the code. A failure shows the server message.
 * Side effects: `POST /api/extension/pair/start` with the demo cookie.
 */
export function ExtensionConnect() {
  const [state, setState] = useState<PairState>({ status: "idle" });

  async function start() {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/extension/pair/start", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const payload: unknown = await response.json();
      const parsed = extensionPairStartResponseSchema.safeParse(payload);
      if (!response.ok || !parsed.success) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          payload.error &&
          typeof payload.error === "object" &&
          "message" in payload.error &&
          typeof payload.error.message === "string"
            ? payload.error.message
            : "The pairing code could not be created.";
        setState({ status: "error", message });
        return;
      }
      setState({
        status: "code",
        code: parsed.data.code,
        expiresAt: parsed.data.expiresAt,
        personaId: parsed.data.personaId,
      });
    } catch {
      setState({ status: "error", message: "The pairing code could not be created." });
    }
  }

  const persona = state.status === "code" ? (state.personaId === "alex" ? "Alex" : "Ishayu") : null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void start()}
        disabled={state.status === "loading"}
        className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink hover:bg-mint disabled:opacity-60"
      >
        {state.status === "loading" ? "Creating code…" : "Connect Chrome extension"}
      </button>
      {state.status === "code" && persona ? (
        <div
          role="dialog"
          aria-label="Chrome extension pairing code"
          className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border border-line bg-surface p-4 text-ink shadow-lg"
        >
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Single-use code</p>
          <p
            className="mt-1 font-mono text-2xl tracking-[0.18em] text-ink"
            data-testid="extension-pair-code"
          >
            {state.code}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Scoped to {persona}&apos;s fictional workspace for about 5 minutes. The extension can
            preview a purchase. It cannot move money.
          </p>
          <p className="mt-1 text-xs text-muted">Expires {formatExpiry(state.expiresAt)}.</p>
          <button
            type="button"
            className="mt-3 text-sm font-medium text-forest"
            onClick={() => void navigator.clipboard.writeText(state.code)}
          >
            Copy code
          </button>
        </div>
      ) : null}
      {state.status === "error" ? (
        <p
          role="alert"
          className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border border-line bg-surface p-3 text-sm text-error"
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

function formatExpiry(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "soon";
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(parsed);
}
