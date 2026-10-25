/**
 * Toolbar popup.
 * Extraction fills the review. Analyze runs only after a click. A non-contract
 * body is shown as an error, never as a forecast.
 */
import { useEffect, useMemo, useState } from "react";
import {
  extensionPairCompleteResponseSchema,
  purchaseDraftSchema,
  purchaseImpactResultSchema,
  type PurchaseDraft,
  type PurchaseImpactResult,
} from "../../../lib/contracts/extension";
import { apiErrorBodySchema } from "../../../lib/contracts/errors";
import {
  LOCAL_BACKEND,
  PRODUCTION_BACKEND,
  STORAGE_BACKEND,
  STORAGE_CAPABILITY,
  STORAGE_DRAFT,
  STORAGE_SELECTION,
} from "../config";
import { dollarsToCents, formatCents } from "../extract/money";
import { manualDraft, type ExtractionOutcome } from "../extract/pipeline";
import { scenarioToday } from "../extract/sanitize";
import { PREVIEW_DISCLAIMER, viewPurchaseImpact, type TimelinePoint } from "./impactView";
import { canAnalyze, reopenPopup, requestAnalyze } from "./model";

interface StoredCapability {
  token: string;
  expiresAt: string;
  personaId: "alex" | "jordan";
}

/**
 * The extension popup.
 *
 * @returns The review and, only after a real impact response, the result.
 * Side effects: reads the active tab when the popup opens, and calls the configured backend when the person asks.
 */
export function Popup() {
  const [backend, setBackend] = useState(PRODUCTION_BACKEND);
  const [capability, setCapability] = useState<StoredCapability | null>(null);
  const [code, setCode] = useState("");
  const [merchant, setMerchant] = useState("");
  const [title, setTitle] = useState("");
  const [amountText, setAmountText] = useState("");
  const [origin, setOrigin] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<PurchaseDraft | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [pageNote, setPageNote] = useState<string | null>(null);
  const [pairError, setPairError] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"checking" | "credit_card">("checking");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseImpactResult | null>(null);

  const draft = useMemo(
    () => currentDraft({ merchant, title, amountText, origin, extracted }),
    [merchant, title, amountText, origin, extracted],
  );
  const review = reopenPopup({
    paired: capability !== null,
    personaId: capability?.personaId ?? null,
    draft,
  });
  const analyzeReview = loading ? requestAnalyze(review) : review;

  useEffect(() => {
    // The popup opens once. Storage is read here, not on every review edit.
    void restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function restore() {
    const local = await chrome.storage.local.get(STORAGE_BACKEND);
    const choice = local[STORAGE_BACKEND];
    const nextBackend = choice === "localhost" ? LOCAL_BACKEND : PRODUCTION_BACKEND;
    setBackend(nextBackend);
    const session = await chrome.storage.session.get([
      STORAGE_CAPABILITY,
      STORAGE_DRAFT,
      STORAGE_SELECTION,
    ]);
    const stored = readCapability(session[STORAGE_CAPABILITY]);
    setCapability(stored);
    const savedDraft = purchaseDraftSchema.safeParse(session[STORAGE_DRAFT]);
    const selection = readOutcome(session[STORAGE_SELECTION]);
    if (selection?.draft) {
      applyDraft(selection.draft, selection.warnings);
      await chrome.storage.session.remove(STORAGE_SELECTION);
      return;
    }
    if (savedDraft.success) {
      applyDraft(savedDraft.data, []);
      return;
    }
    await extractActiveTab();
  }

  function applyDraft(next: PurchaseDraft, nextWarnings: string[]) {
    setExtracted(next);
    setMerchant(next.merchant);
    setTitle(next.title ?? "");
    setAmountText((next.amountCents / 100).toFixed(2));
    setOrigin(next.siteOrigin);
    setWarnings(nextWarnings);
    setResult(null);
    setAnalyzeError(null);
    void chrome.storage.session.set({ [STORAGE_DRAFT]: next });
  }

  async function extractActiveTab() {
    const tabId = await activeTabId();
    if (tabId === null) {
      setPageNote("No active tab. Type the merchant and amount.");
      return;
    }
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ["extract-page.js"] });
      const [injected] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          const reader = (globalThis as { __liquidityExtract?: () => unknown }).__liquidityExtract;
          return reader ? reader() : null;
        },
      });
      const outcome = readOutcome(injected?.result);
      if (!outcome) {
        setPageNote("This page did not return a price. Type the amount.");
        return;
      }
      if (outcome.draft) applyDraft(outcome.draft, outcome.warnings);
      else {
        setWarnings(outcome.warnings);
        if (outcome.draft === null) setPageNote(outcome.warnings[0] ?? "Type the amount.");
      }
    } catch {
      setPageNote(
        "This page can't be read. Chrome blocks extensions on browser pages and some stores. Enter the amount instead.",
      );
    }
  }

  async function selectOnPage() {
    const tabId = await activeTabId();
    if (tabId === null) return;
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ["select-page.js"] });
      setPageNote(
        "Click a price on the page, then reopen Liquidity. That click does not buy anything.",
      );
    } catch {
      setPageNote(
        "This page can't be read. Chrome blocks extensions on browser pages and some stores. Enter the amount instead.",
      );
    }
  }

  async function chooseBackend(next: "production" | "localhost") {
    const url = next === "localhost" ? LOCAL_BACKEND : PRODUCTION_BACKEND;
    setBackend(url);
    await chrome.storage.local.set({ [STORAGE_BACKEND]: next });
  }

  async function pair() {
    setPairError(null);
    try {
      const response = await fetch(`${backend}/api/extension/pair/complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const payload: unknown = await response.json();
      const parsed = extensionPairCompleteResponseSchema.safeParse(payload);
      if (!response.ok || !parsed.success) {
        setPairError(messageOf(payload) ?? "That code was not accepted.");
        return;
      }
      const stored = {
        token: parsed.data.token,
        expiresAt: parsed.data.expiresAt,
        personaId: parsed.data.personaId,
      };
      setCapability(stored);
      await chrome.storage.session.set({ [STORAGE_CAPABILITY]: stored });
      setCode("");
    } catch {
      setPairError("The backend could not be reached.");
    }
  }

  async function disconnect() {
    if (capability) {
      try {
        await fetch(`${backend}/api/extension/disconnect`, {
          method: "POST",
          headers: { authorization: `Bearer ${capability.token}` },
        });
      } catch {
        // Local disconnect still drops the token if the network call fails.
      }
    }
    setCapability(null);
    setResult(null);
    await chrome.storage.session.remove(STORAGE_CAPABILITY);
  }

  async function analyze() {
    if (!capability || !draft || !canAnalyze(analyzeReview)) return;
    setLoading(true);
    setAnalyzeError(null);
    setResult(null);
    try {
      const response = await fetch(`${backend}/api/purchase-impact`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${capability.token}`,
        },
        body: JSON.stringify({ purchase: draft, paymentMethod }),
      });
      const payload: unknown = await response.json();
      const parsed = purchaseImpactResultSchema.safeParse(payload);
      if (!response.ok || !parsed.success) {
        setAnalyzeError(messageOf(payload) ?? "No preview was returned.");
        return;
      }
      setResult(parsed.data);
    } catch {
      setAnalyzeError("The backend could not be reached. No preview was invented.");
    } finally {
      setLoading(false);
    }
  }

  const persona = capability?.personaId === "jordan" ? "Jordan" : capability ? "Alex" : null;

  return (
    <div className="shell">
      <header className="header">
        <span className="mark" aria-hidden="true" />
        <div>
          <h1 className="wordmark">Liquidity</h1>
          <p className="kicker">Purchase impact preview</p>
        </div>
      </header>
      <p className="disclaimer">{PREVIEW_DISCLAIMER}</p>

      <section className="card" aria-label="Workspace pairing">
        {persona ? (
          <>
            <p className="money">Paired to {persona}</p>
            <p className="meta">Fictional workspace. Read-only purchase preview.</p>
            <button type="button" className="secondary" onClick={() => void disconnect()}>
              Disconnect
            </button>
          </>
        ) : (
          <>
            <label className="label">
              Pairing code
              <input
                type="text"
                value={code}
                autoComplete="off"
                spellCheck={false}
                aria-label="Pairing code"
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="primary"
              onClick={() => void pair()}
              disabled={code.trim().length < 4}
            >
              Pair workspace
            </button>
            {pairError ? (
              <p className="alert" role="alert">
                {pairError}
              </p>
            ) : (
              <p className="note">
                On the Liquidity demo, choose Connect Chrome extension. The code lasts about 5
                minutes.
              </p>
            )}
          </>
        )}
        <fieldset className="row" style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className="meta">Backend</legend>
          <label className="choice">
            <input
              type="radio"
              name="backend"
              checked={backend === PRODUCTION_BACKEND}
              onChange={() => void chooseBackend("production")}
            />
            Production
          </label>
          <label className="choice">
            <input
              type="radio"
              name="backend"
              checked={backend === LOCAL_BACKEND}
              onChange={() => void chooseBackend("localhost")}
            />
            This computer
          </label>
        </fieldset>
      </section>

      <section className="card" aria-label="Reviewed purchase">
        <p className="meta">Review the amount before analyzing. You can edit it.</p>
        <label className="label">
          Merchant
          <input
            type="text"
            value={merchant}
            aria-label="Merchant"
            onChange={(event) => setMerchant(event.target.value)}
          />
        </label>
        <label className="label">
          Product
          <input
            type="text"
            value={title}
            aria-label="Product"
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="label">
          Amount in USD
          <input
            type="text"
            inputMode="decimal"
            value={amountText}
            aria-label="Amount in USD"
            onChange={(event) => setAmountText(event.target.value)}
          />
        </label>
        {draft ? (
          <p className="meta">
            {kindLabel(draft)} ·{" "}
            {draft.confidence === "needs_confirmation" ? "Needs confirmation" : draft.confidence} ·{" "}
            {taxLabel(draft)}
          </p>
        ) : (
          <p className="meta">Enter a USD amount. Other currencies are not converted.</p>
        )}
        <fieldset className="row" style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className="meta">Modeled payment</legend>
          <label className="choice">
            <input
              type="radio"
              name="payment"
              checked={paymentMethod === "checking"}
              onChange={() => {
                setPaymentMethod("checking");
                setResult(null);
              }}
            />
            Checking debit
          </label>
          <label className="choice">
            <input
              type="radio"
              name="payment"
              checked={paymentMethod === "credit_card"}
              onChange={() => {
                setPaymentMethod("credit_card");
                setResult(null);
              }}
            />
            Credit card
          </label>
        </fieldset>
        {warnings.map((warning) => (
          <p key={warning} className="warning">
            {warning}
          </p>
        ))}
        {pageNote ? <p className="note">{pageNote}</p> : null}
        <div className="row">
          <button type="button" className="secondary" onClick={() => void selectOnPage()}>
            Select a price
          </button>
          <button type="button" className="secondary" onClick={() => void extractActiveTab()}>
            Read this page
          </button>
        </div>
        <button
          type="button"
          className="primary"
          disabled={!capability || !draft || loading}
          onClick={() => void analyze()}
        >
          {loading ? "Checking the fictional workspace…" : "Analyze impact"}
        </button>
      </section>

      {analyzeError ? (
        <p className="alert" role="alert">
          {analyzeError}
        </p>
      ) : null}
      {result ? <ImpactResult result={result} backend={backend} /> : null}
    </div>
  );
}

function ImpactResult({ result, backend }: { result: PurchaseImpactResult; backend: string }) {
  const view = viewPurchaseImpact(result);
  return (
    <section className="card" aria-label="Purchase impact preview">
      <p className="disclaimer">{view.disclaimer}</p>
      <p className={`badge ${result.affordability}`}>{view.verdict}</p>
      <p className="money">
        {result.purchase.merchant} · {formatCents(result.purchase.amountCents)}
      </p>
      <p className="meta">
        If you buy this, under the assumptions below. Existing payments remain in the forecast.
      </p>
      <p className="meta">Safe to spend</p>
      <p>
        Before this purchase:{" "}
        {view.safeBeforeCents === null
          ? "Not in this forecast."
          : formatCents(view.safeBeforeCents)}
        .
      </p>
      <p>
        After this purchase:{" "}
        {view.safeAfterCents === null ? "Not in this forecast." : formatCents(view.safeAfterCents)}.
      </p>
      <p className="meta">
        Lowest protected cash in the returned forecast. Unverified paychecks are not included.
      </p>
      <p className="meta">Timeline impact</p>
      <ForecastTimeline points={view.timeline} />
      {result.immediate.debitCashDeltaCents !== undefined ? (
        <p>Checking cash change today: {formatCents(result.immediate.debitCashDeltaCents)}.</p>
      ) : null}
      {result.immediate.cardAvailableCreditDeltaCents !== undefined ? (
        <p>
          Available credit change: {formatCents(result.immediate.cardAvailableCreditDeltaCents)}.
        </p>
      ) : null}
      <p>
        Payment timing: {result.paymentTiming.timingConfidence}.
        {result.paymentTiming.projectedPurchasePayableOn
          ? ` Payable ${result.paymentTiming.projectedPurchasePayableOn}.`
          : ""}
      </p>
      {result.existingObligations.length > 0 ? (
        <>
          <p className="meta">Existing payments</p>
          <ul className="list">
            {result.existingObligations.map((item) => (
              <li key={item.id}>
                {item.title} · {formatCents(item.amountCents)} · {item.dueDate}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p>
        {result.incrementalFundingNeededCents === null
          ? "Additional funding: not calculated."
          : `Additional funding could be needed: ${formatCents(result.incrementalFundingNeededCents)}.`}
        {result.firstPotentialShortfallOn
          ? ` Earliest shortfall ${result.firstPotentialShortfallOn}.`
          : ""}
      </p>
      {view.reasons.length > 0 ? (
        <>
          <p className="meta">Reasons</p>
          <ul className="list">
            {view.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </>
      ) : null}
      {result.assumptions.length > 0 ? (
        <ul className="list">
          {result.assumptions.map((item) => (
            <li key={item.id}>
              {item.label} ({item.verification})
            </li>
          ))}
        </ul>
      ) : null}
      <a className="link" href={`${backend}/demo`} target="_blank" rel="noreferrer">
        See full forecast
      </a>
    </section>
  );
}

function currentDraft(input: {
  merchant: string;
  title: string;
  amountText: string;
  origin: string | null;
  extracted: PurchaseDraft | null;
}): PurchaseDraft | null {
  const amountCents = dollarsToCents(input.amountText);
  if (!input.origin || amountCents === null || input.merchant.trim().length === 0) return null;
  const extracted = input.extracted;
  if (
    extracted &&
    extracted.amountCents === amountCents &&
    extracted.merchant === input.merchant.trim() &&
    (extracted.title ?? "") === input.title.trim()
  ) {
    return extracted;
  }
  const manual = manualDraft({
    merchant: input.merchant.trim(),
    siteOrigin: input.origin,
    amountCents,
    intendedPurchaseOn: scenarioToday(),
    ...(input.title.trim() ? { title: input.title.trim() } : {}),
  });
  return manual.ok ? manual.draft : null;
}

function kindLabel(draft: PurchaseDraft): string {
  if (draft.amountKind === "final_total") return "Checkout total";
  if (draft.amountKind === "estimated_total") return "Estimated total";
  if (draft.amountKind === "subtotal") return "Subtotal";
  if (draft.amountKind === "user_entered") return "Amount you entered";
  return "Item price";
}

function taxLabel(draft: PurchaseDraft): string {
  if (draft.taxAndShippingIncluded === true) return "Tax and shipping included";
  if (draft.taxAndShippingIncluded === false) return "Tax and shipping not included";
  return "Tax and shipping unknown";
}

function ForecastTimeline({ points }: { points: readonly TimelinePoint[] }) {
  if (points.length === 0) return <p className="meta">No forecast points were returned.</p>;
  const width = 320;
  const height = 96;
  const pad = 6;
  const values = points.flatMap((point) => [point.beforeCents, point.afterCents]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const xAt = (index: number) =>
    points.length === 1 ? width / 2 : pad + (index * (width - pad * 2)) / (points.length - 1);
  const yAt = (cents: number) => pad + ((height - pad * 2) * (high - cents)) / span;
  const line = (key: "beforeCents" | "afterCents") =>
    points
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${xAt(index).toFixed(1)} ${yAt(point[key]).toFixed(1)}`,
      )
      .join(" ");
  return (
    <>
      <svg
        className="spark"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Protected cash before and after this purchase"
      >
        <path d={line("beforeCents")} fill="none" stroke="#287b63" strokeWidth="2" />
        <path
          d={line("afterCents")}
          fill="none"
          stroke="#cf744b"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
      </svg>
      <p className="meta">Before is the solid line. After is the dashed line.</p>
      <details>
        <summary>Forecast points</summary>
        <ul className="list">
          {points.map((point) => (
            <li key={point.date}>
              {point.date}: before {formatCents(point.beforeCents)}, after{" "}
              {formatCents(point.afterCents)}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function messageOf(payload: unknown): string | null {
  const parsed = apiErrorBodySchema.safeParse(payload);
  return parsed.success ? parsed.data.error.message : null;
}

function readCapability(value: unknown): StoredCapability | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { token?: unknown; expiresAt?: unknown; personaId?: unknown };
  if (typeof row.token !== "string" || typeof row.expiresAt !== "string") return null;
  if (row.personaId !== "alex" && row.personaId !== "jordan") return null;
  if (Date.parse(row.expiresAt) <= Date.now()) return null;
  return { token: row.token, expiresAt: row.expiresAt, personaId: row.personaId };
}

function readOutcome(value: unknown): ExtractionOutcome | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { draft?: unknown; warnings?: unknown };
  const warnings = Array.isArray(row.warnings)
    ? row.warnings.filter((item) => typeof item === "string")
    : [];
  if (row.draft == null)
    return {
      draft: null,
      candidates: [],
      warnings,
      unsupportedCurrencies: [],
      skippedSensitiveFields: 0,
    };
  const parsed = purchaseDraftSchema.safeParse(row.draft);
  if (!parsed.success)
    return {
      draft: null,
      candidates: [],
      warnings,
      unsupportedCurrencies: [],
      skippedSensitiveFields: 0,
    };
  return {
    draft: parsed.data,
    candidates: [],
    warnings,
    unsupportedCurrencies: [],
    skippedSensitiveFields: 0,
  };
}

async function activeTabId(): Promise<number | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return typeof tab?.id === "number" ? tab.id : null;
}
