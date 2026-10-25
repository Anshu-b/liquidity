# Agent activity replay

`GET /api/activity` is a session-scoped, paginated, read-only feed. It reads rows that Convex
already stored. It does not append an audit event, start a provider run, transition a work item, or
call CREAO or Nessie.

## Source

`convex/activity.ts` exports `listActivitySources`. The query authenticates the session token and
collects, by `sessionId`:

- `auditEvents`
- `providerRuns`
- `workItems` (id, plan id, state, snapshot version, title)
- `plans` (id, version, snapshot version, status, invalidated, selected)

Plan actions, explanation facts, and provider bodies are not returned. `result.text` is not a column
on these reads. The query has no insert, patch, or delete.

The Next handler is `app/api/activity/route.ts`. It rejects an `Authorization: Bearer` header with
`403` before the cookie is read, the same guard as the other non-purchase routes. A demo cookie then
scopes the query. The handler calls the memory or HTTP gateway and pages the result in
`app/api/_lib/activityFeed.ts`. Query parameters are `limit` (1–100, default 40) and an optional
`cursor`. An unknown cursor returns `400 INVALID_INPUT` and an empty page is not treated as success.
The handler does not log the response body.

## Event names

`eventType` is the stored audit name. The feed does not mint unused stage names as stored types.
Display titles label the names that exist:

| Stored `eventType`                                                                      | Title                                      |
| --------------------------------------------------------------------------------------- | ------------------------------------------ |
| `scenario_injected`                                                                     | Scenario changed                           |
| `plans_invalidated`                                                                     | Forecast invalidated                       |
| `plan_stored`                                                                           | Candidate generation stored                |
| `work_item_created`                                                                     | Approval requested                         |
| `work_transition` with command `propose`                                                | Approval requested                         |
| `work_transition` with command `approve`                                                | User approved                              |
| `work_transition` with command `reject`                                                 | Approval rejected                          |
| `work_transition_denied` with a `STALE_` reason                                         | Gateway denied a stale plan                |
| other `*_denied`                                                                        | Gateway denied                             |
| `provider_run_started` while the run is pending                                         | CREAO run pending, or Provider run started |
| `provider_run_finished` with CREAO status `completed`                                   | CREAO run completed                        |
| `provider_run_finished` with CREAO status `failed` or `timed_out`                       | CREAO run failed                           |
| `provider_run_finished` for Nessie, operation containing `transfer`, status `completed` | Nessie transfer confirmed                  |
| `note_execution_withheld`                                                               | Execution withheld                         |
| `asset_policy_sale_denied`                                                              | Sale denied by policy                      |

A CREAO title says "completed" only when the stored provider-run status is `completed`. A start row
stays pending until that run leaves `pending`. A failed finish stays failed. A missing CREAO run is
not drawn as completed. Nessie is "confirmed" only for a stored completed transfer. Anything else
keeps the provider status words.

Each row has:

- `id`, the immutable audit id
- `timestamp`
- `actor` (`user`, `system`, `claude`, `creao`, `gateway`, or `provider`), copied from the audit row
- `planId` and `planVersion` when a stored plan matches the work item, the delta, or an evidence ref
- `snapshotVersion` from that plan, else from the delta, else from the work item
- `tone`: `recorded`, `pending`, `failed`, or `denied`
- `details`, a flat record of strings, numbers, booleans, and null

A stale approve is still the user's command. The audit actor stays `user` because that is who sent
it. The denial is the title "Gateway denied a stale plan", `tone: "denied"`, and `allowed: false`.
The work item is not moved.

## What is stripped

Before a delta field can leave the server, a key matching
`text|email|prompt|secret|token|password|ssn|authorization|cookie|result|body|html|key` is dropped.
String values that look like an email address or a secret (`sk-ant-`, `Bearer`, a private key block,
`CONVEX_DEPLOY`, a session token) are dropped. Nested objects are not copied, so a `result.text`
blob cannot ride along as a string. Provider `externalReference` is omitted when it looks like an
email or a secret. The client replay does not put those fields back.

## Replay

The panel is `components/demo/activity/*`, mounted from the existing Activity section on `/demo`
when the screen was built from a live session. Fixture fallback does not call the route.

Live mode polls `GET /api/activity?limit=100` every 8 seconds. Replay copies that array into
component state and steps through it oldest first. Ties on the timestamp break by audit id, which is
how the page is already sorted. Play, pause, and restart change only that local index. Polling stops
while replay is on, so the playback is not mixed with a newer page. "Back to live" resumes polling.
`prefers-reduced-motion: reduce` jumps to the last recorded event and stops, instead of stepping on
a timer.

Replay performs no `POST`, no mutation, and no provider call. The rephrase button on the strategy
panel is a separate control and is not part of playback.

Pending rows are badged "Pending". Failed rows are badged "Failed". Denied rows are badged "Denied".
A CREAO row shows the stored run id (`externalReference`) and the stored status when the provider is
`creao`.

## Presenter

The nine presenter steps are unchanged. The activity beat still opens the existing audit section.
Replay is not a presenter click. The site stays `/`, `/demo`, and `/how-built`.
