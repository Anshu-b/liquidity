/**
 * @module
 * Helpers for route handlers. Agent E imports these when the routes exist.
 * The JSON shapes are defined in `@/lib/contracts`. This file does not start a server.
 */
export { apiErrorBody, httpStatusForError } from "@/lib/contracts";
export type { ApiErrorBody, ApiErrorCode } from "@/lib/contracts";
