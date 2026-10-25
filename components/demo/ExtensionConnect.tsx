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
import { formatPairExpiry, pairingNote, type PairingScreen } from "@/lib/extension/pairingScreen";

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
 * @param props.placement - `above` opens a fixed card beside a footer control.
 *   `below` opens the card in the header, directly under the Connect button. Defaults to `below`.
 * @returns The **Connect Chrome extension** button and, after a successful response, the code popover.
 *   The popover shows the code, the expiry, Copy code, and whose sample workspace it is. It does not name Alex or Jordan.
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

  const inHeader = placement !== "above";
  const card =
    state.status === "code" ? (
      <PairCardBody
        code={state.code}
        note={pairingNote(screen, state.personaId)}
        expiresAt={state.expiresAt}
        copied={copied}
        copyError={copyError}
        onCopy={() => void copy(state.code)}
        compact={inHeader}
      />
    ) : null;

  const open = state.status === "code";

  return (
    <div
      className={inHeader ? "flex flex-col items-start self-start" : "relative"}
      data-placement={placement}
    >
      <button
        type="button"
        onClick={() => void start()}
        disabled={state.status === "loading"}
        aria-expanded={open}
        data-testid="connect-extension"
        className="whitespace-nowrap text-sm text-forest disabled:opacity-60"
      >
        {state.status === "loading" ? "Creating code…" : "Connect Chrome extension"}
      </button>
      {open && inHeader ? <PairPopover>{card}</PairPopover> : null}
      {open && !inHeader && typeof document !== "undefined"
        ? createPortal(
            <AnchoredPairPopover prefer="bottom">{card}</AnchoredPairPopover>,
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
  compact = false,
}: {
  code: string;
  note: string;
  expiresAt: string;
  copied: boolean;
  copyError: string | null;
  onCopy: () => void;
  /** Tighter gaps so a header card does not push the studio past the viewport. */
  compact?: boolean;
}) {
  const gap = compact ? "mt-0.5" : "mt-1";
  return (
    <>
      <p
        className="font-mono text-base tracking-[0.16em] text-ink"
        data-testid="extension-pair-code"
      >
        {code}
      </p>
      <p
        className={`${gap} text-sm text-ink ${compact ? "leading-tight" : "leading-snug"}`}
        data-testid="extension-pair-note"
      >
        {note}
      </p>
      <p className={`${gap} text-sm text-muted`} data-testid="extension-pair-expiry">
        Expires {formatPairExpiry(expiresAt)}.
      </p>
      <button type="button" className={`${gap} text-sm text-forest`} onClick={onCopy}>
        {copied ? "Copied" : "Copy code"}
      </button>
      {copyError ? (
        <p className="mt-0.5 text-sm text-muted" data-testid="extension-pair-copy-help">
          {copyError}
        </p>
      ) : null}
    </>
  );
}

/**
 * Pairing card in normal flow, directly under the Connect button.
 *
 * @param props.children - Code, note, expiry, and copy control.
 * @returns The dialog. It grows the header instead of covering the page.
 * Side effects: none.
 */
function PairPopover({ children }: { children: ReactNode }) {
  return (
    <div
      role="dialog"
      aria-label="Chrome extension pairing code"
      data-testid="extension-pair-popover"
      className="mt-1 w-72 rounded-xl border border-line bg-surface px-3 py-1"
    >
      {children}
    </div>
  );
}

/**
 * Fixed pairing card. It moves to a slot that misses text, bars, nodes, cards, and the funding line.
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
      className="w-72 rounded-xl border border-line bg-surface px-3 py-2"
      style={style}
    >
      {children}
    </div>
  );
}

const STRUCTURE_SELECTORS = [
  "[data-pair-avoid]",
  "[data-testid='balance-bars']",
  "[data-testid='source-node']",
  "[data-testid='goal-node']",
  "[data-testid='strategy-option']",
  "[data-testid='flow-node']",
  "[data-testid='diagram-target']",
  "[data-testid='recommendation']",
  "[data-testid='funding-path']",
  "[data-testid='funding-line']",
  "[data-testid='demo-mode-switch']",
];

/**
 * Rectangles the pairing card must miss, in CSS pixels.
 * Visible text is included, plus bars, diagram nodes, strategy cards, and the funding line.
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
  for (const selector of STRUCTURE_SELECTORS) {
    for (const element of document.querySelectorAll(selector)) {
      if (!(element instanceof Element) || popover.contains(element)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 2 && rect.height <= 2) continue;
      boxes.push(obstacleBox(rect, element.getAttribute("data-testid")));
    }
  }
  return boxes;
}

/** Gives a horizontal funding stroke a box tall enough to stay clear of the card. */
function obstacleBox(rect: DOMRect, testId: string | null): PairingBox {
  if (testId === "funding-path") {
    const mid = (rect.top + rect.bottom) / 2;
    const thickness = Math.max(rect.height, 12);
    return {
      left: rect.left,
      top: mid - thickness / 2,
      right: rect.right,
      bottom: mid + thickness / 2,
    };
  }
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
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
