/**
 * Extractor output. A null draft means the page was not confident enough to prefill.
 */
import type { PurchaseAmountKind, PurchaseDraft } from "../../../lib/contracts/extension";

/** One grounded price. `score` is an internal rank, not a probability. */
export interface PriceCandidate {
  amountCents: number;
  currency: string;
  amountKind: PurchaseAmountKind;
  source: "json_ld" | "semantic_dom";
  label: string;
  score: number;
  installment: boolean;
  crossedOut: boolean;
  /** JSON-LD, meta, Shopify, itemprop, or a merchant price block. Visible text is false. */
  structured: boolean;
}

/**
 * What the extractor will show the person.
 * `draft` is absent when the price is ambiguous, non-USD, or only an installment.
 * Sensitive form values are never copied into this object.
 */
export interface ExtractionOutcome {
  draft: PurchaseDraft | null;
  candidates: PriceCandidate[];
  warnings: string[];
  unsupportedCurrencies: string[];
  skippedSensitiveFields: number;
  /** Hostname such as `bestbuy.com`, including when `draft` is null. */
  merchantHint: string | null;
  /** `og:title` or `document.title`, with a trailing store suffix removed. */
  titleHint: string | null;
}
