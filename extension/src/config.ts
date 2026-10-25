/**
 * Extension endpoints. The production host is the deployed demo. Loopback is the
 * local Next server. Neither value is a secret.
 */

/**
 * Public demo the extension calls unless the person chooses this computer.
 * The apex answers HTTPS 200. `www` redirects to this host and is allowlisted
 * in the manifest. Calls use this origin, not `www`.
 */
export const PRODUCTION_BACKEND = "https://liquidity-app.biz";

/**
 * Previous public demo. Used only when `PRODUCTION_BACKEND` does not answer.
 */
export const PRODUCTION_FALLBACK = "https://liquidity-ten-eosin.vercel.app";

/** Sentence shown when production calls are using `PRODUCTION_FALLBACK`. */
export const PRODUCTION_FALLBACK_NOTE =
  "liquidity-app.biz did not answer, so this preview is using the earlier demo address.";

/** Local Next server. The manifest allows this port only. */
export const LOCAL_BACKEND = "http://127.0.0.1:3000";

/**
 * Unpacked extension id derived from the manifest `key`.
 * Changing the key changes this id. The private key is not in the repository.
 */
export const DEV_EXTENSION_ID = "dbiapegagmglnolinhecelcjklpobnkj";

/** `chrome.storage.local` key for the backend choice. Not a credential. */
export const STORAGE_BACKEND = "liquidityBackend";

/** `chrome.storage.session` key for the capability. Cleared when the browser closes. */
export const STORAGE_CAPABILITY = "liquidityCapability";

/** `chrome.storage.session` key for an old unscoped draft. The popup no longer reads it. */
export const STORAGE_DRAFT = "liquidityDraft";

/** `chrome.storage.session` key for drafts keyed by tab id and page URL. */
export const STORAGE_DRAFTS = "liquidityDrafts";

/** `chrome.storage.session` key written by the price-select script. */
export const STORAGE_SELECTION = "pendingSelection";
