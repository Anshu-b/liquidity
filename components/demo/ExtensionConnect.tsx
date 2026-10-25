/**
 * @module
 * Pairing-code control for the Chrome extension.
 * The code is single-use. This component never receives a bearer token.
 */
"use client";

import { useState } from "react";
import { ApiClientError, createDemoSession } from "@/lib/api/client";
import { extensionPairStartResponseSchema } from "@/lib/contracts";

type PairState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "code"; code: string; expiresAt: string; personaId: "alex" | "jordan" }
  | { status: "error"; message: string };

/**
 * Mints a pairing code for Alex's fictional workspace.
 *
 * Jeronimo does not open a demo session, and `POST /api/extension/pair/start`
 * requires one. This opens or resumes Alex, then asks for the code. The
 * extension exchanges that code at `POST /api/extension/pair/complete`.
 *
 * @returns A button and, after a successful response, the code. A failure shows the server message.
 * Side effects: `POST /api/session`, then `POST /api/extension/pair/start`.
 */
export function ExtensionConnect() {
  const [state, setState] = useState<PairState>({ status: "idle" });

  async function start() {
    setState({ status: "loading" });
    try {
      await createDemoSession("alex");
      const response = await fetch("/api/extension/pair/start", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const payload: unknown = await response.json();
      const parsed = extensionPairStartResponseSchema.safeParse(payload);
      if (!response.ok || !parsed.success) {
        setState({ status: "error", message: messageOf(payload) });
        return;
      }
      setState({
        status: "code",
        code: parsed.data.code,
        expiresAt: parsed.data.expiresAt,
        personaId: parsed.data.personaId,
      });
    } catch (error) {
      const message =
        error instanceof ApiClientError ? error.message : "The pairing code could not be created.";
      setState({ status: "error", message });
    }
  }

  const persona = state.status === "code" ? (state.personaId === "alex" ? "Alex" : "Jordan") : null;

  return (
    <div>
      <button
        type="button"
        onClick={() => void start()}
        disabled={state.status === "loading"}
        data-testid="connect-extension"
        className="text-sm text-forest disabled:opacity-60"
      >
        {state.status === "loading" ? "Creating code…" : "Connect extension"}
      </button>
      {state.status === "code" && persona ? (
        <div className="mt-2" role="status" aria-label="Chrome extension pairing code">
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Single-use code</p>
          <p
            className="mt-1 font-mono text-lg tracking-[0.18em] text-ink"
            data-testid="extension-pair-code"
          >
            {state.code}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Scoped to {persona}&apos;s fictional workspace for about 5 minutes. The extension can
            preview a purchase. It cannot move money.
          </p>
          <p className="mt-1 text-xs text-muted">Expires {formatExpiry(state.expiresAt)}.</p>
        </div>
      ) : null}
      {state.status === "error" ? (
        <p role="alert" className="mt-2 text-sm text-error">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

function messageOf(payload: unknown): string {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    payload.error &&
    typeof payload.error === "object" &&
    "message" in payload.error &&
    typeof payload.error.message === "string"
  ) {
    return payload.error.message;
  }
  return "The pairing code could not be created.";
}

function formatExpiry(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "soon";
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(parsed);
}
