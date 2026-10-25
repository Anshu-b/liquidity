/**
 * @module
 * Pairing-code control for the Chrome extension.
 * The code is single-use. This component never receives a bearer token.
 */
"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { extensionPairStartResponseSchema } from "@/lib/contracts";
import { pairingCardSlot, type PairingBox } from "@/components/demo/pairingCardSlot";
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
 * @param props.placement - `above` prefers a clear slot low on the right, over a bottom bar.
 *   `below` prefers a clear slot high on the right. Defaults to `below`.
 *   Either way the card is fixed and misses other visible text.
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
      {state.status === "code" && typeof document !== "undefined"
        ? createPortal(
            <AnchoredPairPopover prefer={placement === "above" ? "bottom" : "top"}>
              {card}
            </AnchoredPairPopover>,
            document.body,
          )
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
 * Fixed pairing card. It moves to a slot that does not cover other visible text.
 *
 * @param props.children - Code, note, expiry, and copy control.
 * @param props.prefer - `bottom` stays low on the right. `top` stays high on the right.
 * @returns The dialog, portaled by the caller. Hidden until its box is measured.
 * Side effects: reads layout after commit and when the page text changes.
 */
function AnchoredPairPopover({
  children,
  prefer,
}: {
  children: ReactNode;
  prefer: "top" | "bottom";
}) {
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
    let frame = 0;
    const place = () => {
      frame = 0;
      const slot = pairingCardSlot(
        {
          width: node.offsetWidth,
          height: node.offsetHeight,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        },
        pageObstacles(node),
        prefer,
      );
      setStyle((current) => {
        if (
          current.top === slot.top &&
          current.left === slot.left &&
          current.visibility === "visible"
        ) {
          return current;
        }
        return {
          position: "fixed",
          top: slot.top,
          left: slot.left,
          visibility: "visible",
          zIndex: 90,
        };
      });
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(place);
    };
    place();
    const resize = new ResizeObserver(schedule);
    resize.observe(node);
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [prefer]);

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

/**
 * Rectangles the pairing card must miss, in CSS pixels.
 * Visible text is included, plus any `[data-pair-avoid]` box such as the studio header.
 */
function pageObstacles(popover: HTMLElement): PairingBox[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const boxes: PairingBox[] = [];
  let node = walker.nextNode();
  while (node) {
    const current = node;
    node = walker.nextNode();
    if (popover.contains(current)) continue;
    const text = current.textContent?.trim() ?? "";
    if (!text) continue;
    const parent = current.parentElement;
    if (!parent) continue;
    const computed = getComputedStyle(parent);
    if (computed.display === "none" || computed.visibility === "hidden") continue;
    const range = document.createRange();
    range.selectNodeContents(current);
    for (const rect of range.getClientRects()) {
      if (rect.width <= 2 || rect.height <= 2) continue;
      boxes.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
    }
  }
  for (const element of document.querySelectorAll("[data-pair-avoid]")) {
    if (!(element instanceof HTMLElement) || popover.contains(element)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 2 || rect.height <= 2) continue;
    boxes.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
  }
  return boxes;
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
