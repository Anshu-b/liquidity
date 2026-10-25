/**
 * @module
 * Pairing-code control for the Chrome extension.
 * The code is single-use. This component never receives a bearer token.
 */
"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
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
 *   `below` opens a fixed card clear of any `[data-pair-avoid]` box. Defaults to `below`.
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

  const card =
    state.status === "code" ? (
      <PairCardBody
        code={state.code}
        note={pairingNote(screen, state.personaId)}
        expiresAt={state.expiresAt}
        copied={copied}
        copyError={copyError}
        onCopy={() => void copy(state.code)}
      />
    ) : null;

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
      {state.status === "code" && placement === "above" ? (
        <div
          role="dialog"
          aria-label="Chrome extension pairing code"
          data-testid="extension-pair-popover"
          className="absolute right-0 bottom-full z-20 mb-2 w-72 rounded-xl border border-line bg-surface p-3"
        >
          {card}
        </div>
      ) : null}
      {state.status === "code" && placement === "below" && typeof document !== "undefined"
        ? createPortal(<AnchoredPairPopover>{card}</AnchoredPairPopover>, document.body)
        : null}
      {state.status === "error" ? (
        <p role="alert" className="mt-2 text-sm text-error">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

function PairCardBody({
  code,
  note,
  expiresAt,
  copied,
  copyError,
  onCopy,
}: {
  code: string;
  note: string;
  expiresAt: string;
  copied: boolean;
  copyError: string | null;
  onCopy: () => void;
}) {
  return (
    <>
      <p className="text-sm uppercase tracking-[0.14em] text-muted">Single-use code</p>
      <p
        className="mt-1 font-mono text-lg tracking-[0.18em] text-ink"
        data-testid="extension-pair-code"
      >
        {code}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-ink" data-testid="extension-pair-note">
        {note}
      </p>
      <p className="mt-1 text-sm text-muted">Expires {formatExpiry(expiresAt)}.</p>
      <button type="button" className="mt-2 text-sm text-forest" onClick={onCopy}>
        {copied ? "Copied" : "Copy code"}
      </button>
      {copyError ? (
        <p role="alert" className="mt-1 text-sm text-error">
          {copyError}
        </p>
      ) : null}
    </>
  );
}

/**
 * Fixed pairing card. It sits below every `[data-pair-avoid]` box when one fits.
 *
 * @param props.children - Code, note, expiry, and copy control.
 * @returns The dialog, portaled by the caller. Hidden until its box is measured.
 * Side effects: reads layout after commit.
 */
function AnchoredPairPopover({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({
    position: "fixed",
    top: 16,
    left: 16,
    visibility: "hidden",
    zIndex: 90,
  });

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const margin = 16;
    const gap = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const obstacles = [...document.querySelectorAll("[data-pair-avoid]")].map((el) =>
      el.getBoundingClientRect(),
    );
    const floor = obstacles.reduce((max, box) => Math.max(max, box.bottom), 0);
    const candidates = [
      { top: floor + gap, left: vw - width - margin },
      { top: floor + gap, left: margin },
      {
        top: Math.max(margin, (vh - height) / 2),
        left: Math.max(margin, (vw - width) / 2),
      },
      { top: vh - height - margin, left: vw - width - margin },
    ];
    const chosen =
      candidates.find(
        (spot) =>
          insideViewport(spot, width, height, vw, vh, margin) &&
          !hits(spot, width, height, obstacles, 8),
      ) ??
      candidates.find((spot) => insideViewport(spot, width, height, vw, vh, margin)) ??
      candidates[2];
    setStyle({
      position: "fixed",
      top: chosen?.top ?? margin,
      left: chosen?.left ?? margin,
      visibility: "visible",
      zIndex: 90,
    });
  }, []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Chrome extension pairing code"
      data-testid="extension-pair-popover"
      className="w-72 rounded-xl border border-line bg-surface p-3"
      style={style}
    >
      {children}
    </div>
  );
}

function insideViewport(
  spot: { top: number; left: number },
  width: number,
  height: number,
  vw: number,
  vh: number,
  margin: number,
): boolean {
  return (
    spot.left >= margin &&
    spot.top >= margin &&
    spot.left + width <= vw - margin &&
    spot.top + height <= vh - margin
  );
}

function hits(
  spot: { top: number; left: number },
  width: number,
  height: number,
  obstacles: DOMRect[],
  gap: number,
): boolean {
  const box = {
    left: spot.left - gap,
    right: spot.left + width + gap,
    top: spot.top - gap,
    bottom: spot.top + height + gap,
  };
  return obstacles.some(
    (obstacle) =>
      box.left < obstacle.right &&
      box.right > obstacle.left &&
      box.top < obstacle.bottom &&
      box.bottom > obstacle.top,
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
