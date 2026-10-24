/**
 * @module
 * Planned append-only audit log.
 * Every accepted or denied transition writes one event in the same mutation as
 * the work-item update. Rows are not deleted.
 */
export const PLANNED_AUDIT_FUNCTIONS = ["appendAuditEvent", "listAuditEvents"] as const;

/** What an audit row is allowed to contain. */
export const AUDIT_RULES = [
  "Store reason codes, hashes, and evidence ids.",
  "Do not store access tokens, raw provider bodies, or bank-export files.",
  "A denied write still appends an event when persisting the denial cannot leak another session.",
] as const;
