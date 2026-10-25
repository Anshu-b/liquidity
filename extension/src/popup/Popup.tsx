/**
 * Toolbar popup.
 * Extraction fills the review. Analyze runs only after a click. A non-contract
 * body is shown as an error, never as a forecast.
 */
import { useEffect, useMemo, useState } from "react";
import {
  extensionPairCompleteResponseSchema,
  purchaseDraftSchema,
  type PurchaseDraft,
  type PurchaseImpactResult,
} from "../../../lib/contracts/extension";
import { apiErrorBodySchema } from "../../../lib/contracts/errors";
import { fetchBackend, resolveProductionOrigin } from "../backend";
import {
  LOCAL_BACKEND,
  PRODUCTION_BACKEND,
  PRODUCTION_FALLBACK_NOTE,
  STORAGE_BACKEND,
  STORAGE_CAPABILITY,
  STORAGE_DRAFTS,
  STORAGE_SELECTION,
} from "../config";
import { formatCents } from "../extract/money";
import { type ExtractionOutcome } from "../extract/pipeline";
import { merchantFromOrigin, originOfPage, scenarioToday } from "../extract/sanitize";
import { PREVIEW_DISCLAIMER, viewPurchaseImpact, type TimelinePoint } from "./impactView";
import { EMPTY_EXTRAS, parsePurchaseImpact, type ImpactExtras } from "./impactParse";
import {
  buildReviewDraft,
  canAnalyze,
  draftForTab,
  keepPickedDraft,
  pageKey,
  priceProvenance,
  rememberDraft,
  reopenPopup,
  requestAnalyze,
  selectionMatches,
  type StoredSelection,
  type StoredTabDraft,
} from "./model";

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
  const [backendChoice, setBackendChoice] = useState<"production" | "localhost">("production");
  const [backend, setBackend] = useState(PRODUCTION_BACKEND);
  const [backendNote, setBackendNote] = useState<string | null>(null);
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
  const [extras, setExtras] = useState<ImpactExtras>(EMPTY_EXTRAS);
  const [tabId, setTabId] = useState<number | null>(null);
  const [pageUrl, setPageUrl] = useState<string | null>(null);

  const draft = useMemo(
    () =>
      buildReviewDraft({
        merchant,
        title,
        amountText,
        origin,
        extracted,
        intendedPurchaseOn: scenarioToday(),
      }),
    [merchant, title, amountText, origin, extracted],
  );
  const review = reopenPopup({
    paired: capability !== null,
    personaId: capability?.personaId ?? null,
    draft,
  });
  const analyzeReview = loading ? requestAnalyze(review) : review;

  useEffect(() => {
    if (tabId === null || !pageUrl || !draft) return;
    void persistDraft(tabId, pageUrl, draft);
  }, [draft, tabId, pageUrl]);

  useEffect(() => {
    // The popup opens once. Storage is read here, not on every review edit.
    void restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function restore() {
    const local = await chrome.storage.local.get(STORAGE_BACKEND);
    const choice = local[STORAGE_BACKEND] === "localhost" ? "localhost" : "production";
    setBackendChoice(choice);
    if (choice === "localhost") {
      setBackend(LOCAL_BACKEND);
      setBackendNote(null);
    } else {
      const resolved = await resolveProductionOrigin();
      setBackend(resolved.origin);
      setBackendNote(resolved.fellBack ? PRODUCTION_FALLBACK_NOTE : null);
    }
    const session = await chrome.storage.session.get([
      STORAGE_CAPABILITY,
      STORAGE_DRAFTS,
      STORAGE_SELECTION,
    ]);
    const stored = readCapability(session[STORAGE_CAPABILITY]);
    setCapability(stored);
    const tab = await activeTab();
    setTabId(tab.id);
    setPageUrl(tab.url);
    const tabOrigin = tab.url ? originOfPage(tab.url) : null;
    setOrigin(tabOrigin);
    const selection = readSelection(session[STORAGE_SELECTION]);
    const records = readDraftRecords(session[STORAGE_DRAFTS]);
    if (
      selection?.draft &&
      tab.id !== null &&
      tab.url &&
      selectionMatches(selection, tab.id, tab.url)
    ) {
      const next = keepPickedDraft(records, selection, tab.id, tab.url);
      await chrome.storage.session.set({ [STORAGE_DRAFTS]: next });
      await chrome.storage.session.remove(STORAGE_SELECTION);
      applyDraft(selection.draft, selection.warnings, tab);
      return;
    }
    if (selection) await chrome.storage.session.remove(STORAGE_SELECTION);
    const saved = tab.id !== null && tab.url ? draftForTab(records, tab.id, tab.url) : null;
    if (saved) {
      applyDraft(saved, [], tab);
      return;
    }
    await extractActiveTab(tab);
  }

  function applyDraft(next: PurchaseDraft, nextWarnings: string[], tab: ActiveTab) {
    setExtracted(next);
    setMerchant(next.merchant);
    setTitle(next.title ?? "");
    setAmountText((next.amountCents / 100).toFixed(2));
    setOrigin(next.siteOrigin);
    setWarnings(uniqueWarnings(nextWarnings));
    setPageNote(null);
    setResult(null);
    setExtras(EMPTY_EXTRAS);
    setAnalyzeError(null);
    if (tab.id !== null && tab.url) void persistDraft(tab.id, tab.url, next);
  }

  function clearReview(tab: ActiveTab) {
    setExtracted(null);
    setMerchant("");
    setTitle("");
    setAmountText("");
    setWarnings([]);
    setPageNote(null);
    setResult(null);
    setExtras(EMPTY_EXTRAS);
    setAnalyzeError(null);
    const tabOrigin = tab.url ? originOfPage(tab.url) : null;
    setOrigin(tabOrigin);
    setMerchant(merchantLabel(tabOrigin));
    setTabId(tab.id);
    setPageUrl(tab.url);
  }

  async function extractActiveTab(known?: ActiveTab) {
    const tab = known ?? (await activeTab());
    setTabId(tab.id);
    setPageUrl(tab.url);
    clearReview(tab);
    if (tab.id === null) {
      setPageNote("No active tab. Type the merchant and amount.");
      return;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["extract-page.js"],
      });
      const [injected] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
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
      if (outcome.draft) applyDraft(outcome.draft, outcome.warnings, tab);
      else {
        setWarnings(uniqueWarnings(outcome.warnings));
        if (outcome.merchantHint) setMerchant(outcome.merchantHint);
        if (outcome.titleHint) setTitle(outcome.titleHint);
      }
    } catch {
      setPageNote(
        "This page can't be read. Chrome blocks extensions on browser pages and some stores. Enter the amount instead.",
      );
    }
  }

  async function selectOnPage() {
    const tab = await activeTab();
    if (tab.id === null) return;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (id: number) => {
          (globalThis as { __liquidityTabId?: number }).__liquidityTabId = id;
        },
        args: [tab.id],
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["select-page.js"],
      });
      window.close();
    } catch {
      setPageNote(
        "This page can't be read. Chrome blocks extensions on browser pages and some stores. Enter the amount instead.",
      );
    }
  }

  async function chooseBackend(next: "production" | "localhost") {
    setBackendChoice(next);
    await chrome.storage.local.set({ [STORAGE_BACKEND]: next });
    if (next === "localhost") {
      setBackend(LOCAL_BACKEND);
      setBackendNote(null);
      return;
    }
    const resolved = await resolveProductionOrigin();
    setBackend(resolved.origin);
    setBackendNote(resolved.fellBack ? PRODUCTION_FALLBACK_NOTE : null);
  }

  async function callBackend(path: string, init: RequestInit): Promise<Response> {
    const called = await fetchBackend(backend, path, init, backendChoice === "production");
    if (called.fellBack) {
      setBackend(called.origin);
      setBackendNote(PRODUCTION_FALLBACK_NOTE);
    }
    return called.response;
  }

  async function pair() {
    setPairError(null);
    try {
      const response = await callBackend("/api/extension/pair/complete", {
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
        await callBackend("/api/extension/disconnect", {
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
    setExtras(EMPTY_EXTRAS);
    try {
      const response = await callBackend("/api/purchase-impact", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${capability.token}`,
        },
        body: JSON.stringify({ purchase: draft, paymentMethod }),
      });
      const payload: unknown = await response.json();
      const parsed = parsePurchaseImpact(payload);
      if (!response.ok || !parsed) {
        setAnalyzeError(messageOf(payload) ?? "No preview was returned.");
        return;
      }
      setResult(parsed.result);
      setExtras(parsed.extras);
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
          <p className="kicker">Can I afford this?</p>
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
                On the Liquidity demo, open Developer details and choose Connect extension. The code
                lasts about 5 minutes.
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
              checked={backendChoice === "production"}
              onChange={() => void chooseBackend("production")}
            />
            Production
          </label>
          <label className="choice">
            <input
              type="radio"
              name="backend"
              checked={backendChoice === "localhost"}
              onChange={() => void chooseBackend("localhost")}
            />
            This computer
          </label>
        </fieldset>
        {backendNote ? <p className="note">{backendNote}</p> : null}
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
          <>
            {priceProvenance(draft) === "Picked from page" ? (
              <p className="provenance">Picked from page</p>
            ) : (
              <p className="meta">{priceProvenance(draft)}</p>
            )}
            <p className="meta">
              {kindLabel(draft)}
              {draft.confidence === "needs_confirmation" ? " · Confirm this amount" : ""} ·{" "}
              {taxLabel(draft)}
            </p>
          </>
        ) : (
          <p className="meta">Enter a USD amount. Other currencies are not converted.</p>
        )}
        <fieldset className="row" style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className="meta">How would you pay at checkout?</legend>
          <label className="choice">
            <input
              type="radio"
              name="payment"
              checked={paymentMethod === "checking"}
              onChange={() => {
                setPaymentMethod("checking");
                setResult(null);
                setExtras(EMPTY_EXTRAS);
              }}
            />
            Debit from checking
          </label>
          <label className="choice">
            <input
              type="radio"
              name="payment"
              checked={paymentMethod === "credit_card"}
              onChange={() => {
                setPaymentMethod("credit_card");
                setResult(null);
                setExtras(EMPTY_EXTRAS);
              }}
            />
            Credit card
          </label>
        </fieldset>
        <p className="note">
          A card is how you pay the store. It is not the account that later covers the bill. This
          preview does not buy, transfer, or sell anything.
        </p>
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
          {loading ? "Checking the fictional workspace…" : "Preview this purchase"}
        </button>
      </section>

      {analyzeError ? (
        <p className="alert" role="alert">
          {analyzeError}
        </p>
      ) : null}
      {result ? <ImpactResult result={result} extras={extras} backend={backend} /> : null}
    </div>
  );
}

function ImpactResult({
  result,
  extras,
  backend,
}: {
  result: PurchaseImpactResult;
  extras: ImpactExtras;
  backend: string;
}) {
  const view = viewPurchaseImpact(result, extras);
  return (
    <section className="card" aria-label="Purchase impact preview">
      <p className="disclaimer">{view.disclaimer}</p>
      <p className="question">Can I afford this?</p>
      <p className={`badge ${view.verdictTone}`}>{view.verdict}</p>
      <p className="money">
        {result.purchase.merchant} · {formatCents(result.purchase.amountCents)}
      </p>
      <p>{view.affordAnswer}</p>
      <p className="question">Recommended way to pay</p>
      <div className="split">
        <div>
          <p className="meta">At checkout</p>
          <p className="money">{view.checkoutLabel}</p>
        </div>
        <div>
          <p className="meta">Where the money comes from</p>
          <p>{view.sourceOfFunds}</p>
        </div>
      </div>
      <p>{view.payAnswer}</p>
      <p className="question">When money moves</p>
      <p>{view.timingAnswer}</p>
      <details className="evidence">
        <summary>Evidence</summary>
        <p className="meta">{view.figureLabel}</p>
        {view.safeToSpendMode === "card" ? (
          <>
            <p>
              Checking today:{" "}
              {view.safeBeforeCents === null ? "Not computed." : formatCents(view.safeBeforeCents)}.
            </p>
            <p>
              {view.safeAfterCents === null
                ? "After this card bill is included: not computed."
                : view.safeAfterCents === view.safeBeforeCents
                  ? "This card purchase does not reduce that figure today."
                  : `After this card bill is included: ${formatCents(view.safeAfterCents)}.`}
            </p>
          </>
        ) : (
          <>
            <p>
              Before this purchase:{" "}
              {view.safeBeforeCents === null ? "Not computed." : formatCents(view.safeBeforeCents)}.
            </p>
            <p>
              After this purchase:{" "}
              {view.safeAfterCents === null ? "Not computed." : formatCents(view.safeAfterCents)}.
            </p>
          </>
        )}
        <p className="meta">{view.safeNote}</p>
        <p>{view.fundingNote}</p>
        {view.details.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p className="meta">Cash set aside over time. The lines are not the figure above.</p>
        <ForecastTimeline points={view.timeline} />
        {result.immediate.debitCashDeltaCents !== undefined ? (
          <p>Checking change: {formatCents(result.immediate.debitCashDeltaCents)}.</p>
        ) : null}
        {result.immediate.cardAvailableCreditDeltaCents !== undefined ? (
          <p>
            Available credit change: {formatCents(result.immediate.cardAvailableCreditDeltaCents)}.
          </p>
        ) : null}
        {result.existingObligations.length > 0 ? (
          <>
            <p className="meta">Bills already on the calendar</p>
            <ul className="list">
              {result.existingObligations.map((item) => (
                <li key={item.id}>
                  {item.title} · {formatCents(item.amountCents)} · {item.dueDate}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {view.alternatives.length > 0 ? (
          <>
            <p className="meta">Other options</p>
            <ul className="list">
              {view.alternatives.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </>
        ) : null}
        {view.reasons.length > 0 ? (
          <>
            <p className="meta">Notes</p>
            <ul className="list">
              {view.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </>
        ) : null}
        {view.assumptions.length > 0 ? (
          <ul className="list">
            {view.assumptions.map((item) => (
              <li key={item.id}>{item.label}</li>
            ))}
          </ul>
        ) : null}
      </details>
      <a className="link" href={`${backend}/demo`} target="_blank" rel="noreferrer">
        See the full picture
      </a>
    </section>
  );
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
  const row = value as {
    draft?: unknown;
    warnings?: unknown;
    merchantHint?: unknown;
    titleHint?: unknown;
  };
  const warnings = Array.isArray(row.warnings)
    ? row.warnings.filter((item) => typeof item === "string")
    : [];
  const merchantHint = typeof row.merchantHint === "string" ? row.merchantHint : null;
  const titleHint = typeof row.titleHint === "string" ? row.titleHint : null;
  if (row.draft == null)
    return {
      draft: null,
      candidates: [],
      warnings,
      unsupportedCurrencies: [],
      skippedSensitiveFields: 0,
      merchantHint,
      titleHint,
    };
  const parsed = purchaseDraftSchema.safeParse(row.draft);
  if (!parsed.success)
    return {
      draft: null,
      candidates: [],
      warnings,
      unsupportedCurrencies: [],
      skippedSensitiveFields: 0,
      merchantHint,
      titleHint,
    };
  return {
    draft: parsed.data,
    candidates: [],
    warnings,
    unsupportedCurrencies: [],
    skippedSensitiveFields: 0,
    merchantHint,
    titleHint,
  };
}

function merchantLabel(origin: string | null): string {
  if (!origin) return "";
  try {
    return merchantFromOrigin(origin);
  } catch {
    return "";
  }
}

interface ActiveTab {
  id: number | null;
  url: string | null;
}

async function activeTab(): Promise<ActiveTab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return {
    id: typeof tab?.id === "number" ? tab.id : null,
    url: typeof tab?.url === "string" ? tab.url : null,
  };
}

function uniqueWarnings(warnings: readonly string[]): string[] {
  return [...new Set(warnings)];
}

function readDraftRecords(value: unknown): StoredTabDraft[] {
  if (!Array.isArray(value)) return [];
  const records: StoredTabDraft[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as { tabId?: unknown; pageUrl?: unknown; draft?: unknown };
    if (typeof row.tabId !== "number" || typeof row.pageUrl !== "string") continue;
    const draft = purchaseDraftSchema.safeParse(row.draft);
    if (!draft.success) continue;
    records.push({ tabId: row.tabId, pageUrl: row.pageUrl, draft: draft.data });
  }
  return records;
}

function readSelection(value: unknown): StoredSelection | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { tabId?: unknown; pageUrl?: unknown; draft?: unknown; warnings?: unknown };
  if (typeof row.pageUrl !== "string") return null;
  const warnings = Array.isArray(row.warnings)
    ? row.warnings.filter((item) => typeof item === "string")
    : [];
  const draft = row.draft == null ? null : purchaseDraftSchema.safeParse(row.draft);
  if (draft && !draft.success) return { tabId: 0, pageUrl: row.pageUrl, draft: null, warnings };
  return {
    tabId: typeof row.tabId === "number" ? row.tabId : 0,
    pageUrl: row.pageUrl,
    draft: draft && draft.success ? draft.data : null,
    warnings,
  };
}

async function persistDraft(tabId: number, pageUrl: string, draft: PurchaseDraft): Promise<void> {
  const session = await chrome.storage.session.get(STORAGE_DRAFTS);
  const records = readDraftRecords(session[STORAGE_DRAFTS]);
  const next = rememberDraft(records, { tabId, pageUrl: pageKey(pageUrl), draft });
  await chrome.storage.session.set({ [STORAGE_DRAFTS]: next });
}
