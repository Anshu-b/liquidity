# `lib/api`

Browser and handler helpers for the BFF. Agent E implements `fetchWorkspace`. The scaffold
re-exports the error helpers and throws from the client.

## Owns

| Export                               | Role                                                |
| ------------------------------------ | --------------------------------------------------- |
| `apiErrorBody`, `httpStatusForError` | Safe error JSON. Re-exported from contracts.        |
| `fetchWorkspace`                     | `GET /api/workspace` with the cookie. Throws today. |

## Public interface

`fetchWorkspace(): Promise<WorkspaceSnapshot>`. The implementation sends credentials so the HttpOnly
cookie is included. It does not accept a persona id argument.

## Must not import

`lib/finance`, `convex`, provider SDKs, or `lib/demo`. The browser client talks HTTP only. Route
handlers live in `app/api` and may use the engine. This client must not.
