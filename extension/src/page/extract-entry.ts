/**
 * Page-world entry for a user-invoked extraction.
 * Runs in the extension isolated world. It does not inject markup.
 */
import { extractPurchase } from "../extract/pipeline";

const root = globalThis as { __liquidityExtract?: () => unknown };

root.__liquidityExtract = () => extractPurchase(document, location.href);
