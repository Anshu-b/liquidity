/**
 * Extension endpoints. The production host is the deployed demo. Loopback is the
 * local Next server. Neither value is a secret.
 */

/** Public demo the extension calls unless the person chooses this computer. */
export const PRODUCTION_BACKEND = "https://liquidity-ten-eosin.vercel.app";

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
