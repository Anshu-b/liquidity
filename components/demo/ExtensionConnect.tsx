/**
 * @module
 * Pairing-code control for the Chrome extension.
 * The code is single-use. This component never receives a bearer token.
 */
"use client";

import { useState } from "react";
import { extensionPairStartResponseSchema } from "@/lib/contracts";
import { pairingNote, type PairingScreen } from "@/lib/extension/pairingScreen";

export type { PairingScreen };

type PairState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "code"; code: string; expiresAt: string; personaId: "alex" | "jordan" }
  | { status: "error"; message: string };

/**
 * Mints a single-use pairing code for the persona on screen.
 *
 * @param props.screen - Who this page is showing. `jeronimo` is the `/demo` default.
 *   `jordan` and `ishayu` are Capital Studio. `custom` is the later sandbox.
 *   Pass the screen; the server chooses the seeded workspace.
 * @param props.placement - `above` opens the popover upward from a bottom bar.
 *   `below` hangs it from a header control. Defaults to `below`.
 * @returns The **Connect Chrome extension** button and, after a successful response, the code popover.
 *   The popover shows the code, the expiry, Copy code, and the sample accounts. It does not name a persona.
 *   A failure shows the server message. The bearer token is never in this response.
 * Side effects: `POST /api/extension/pair/start` with `{ screen }`. The server sets the demo cookie.
 */
export function ExtensionConnect({
  screen,
  placement = "below",
}: {
  screen: PairingScreen;
  placement?: "above" | "below";
}) {
  const [state, setState] = useState<PairState>({ status: "idle" });
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  async function start() {
    setState({ status: "loading" });
    setCopied(false);
    setCopyError(null);
    try {
      const response = await fetch("/api/extension/pair/start", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ screen }),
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
    } catch {
      setState({ status: "error", message: "The pairing code could not be created." });
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setCopyError(null);
    } catch {
      setCopied(false);
      setCopyError("Copy the code from the line above.");
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void start()}
        disabled={state.status === "loading"}
        aria-expanded={state.status === "code"}
        data-testid="connect-extension"
        className="whitespace-nowrap text-sm text-forest disabled:opacity-60"
      >
        {state.status === "loading" ? "Creating code…" : "Connect Chrome extension"}
      </button>
      {state.status === "code" ? (
        <div
          role="dialog"
          aria-label="Chrome extension pairing code"
          className={`absolute right-0 z-20 w-72 rounded-xl border border-line bg-surface p-3 ${
            placement === "above" ? "bottom-full mb-2" : "top-full mt-2"
          }`}
        >
          <p className="text-sm uppercase tracking-[0.14em] text-muted">Single-use code</p>
          <p
            className="mt-1 font-mono text-lg tracking-[0.18em] text-ink"
            data-testid="extension-pair-code"
          >
            {state.code}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink" data-testid="extension-pair-note">
            {pairingNote(screen, state.personaId)}
          </p>
          <p className="mt-1 text-sm text-muted">Expires {formatExpiry(state.expiresAt)}.</p>
          <button
            type="button"
            className="mt-2 text-sm text-forest"
            onClick={() => void copy(state.code)}
          >
            {copied ? "Copied" : "Copy code"}
          </button>
          {copyError ? (
            <p role="alert" className="mt-1 text-sm text-error">
              {copyError}
            </p>
          ) : null}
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
