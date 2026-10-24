# `components/brand`

The shell chrome: wordmark and header. Agent C may restyle these files. The links stay `/`, `/demo`,
and `/how-built`. There is no login link.

## Owns

- `Logo.tsx` — text wordmark, DM Sans, links home. Fraunces is not used here.
- `Nav.tsx` — sticky header used by `app/layout.tsx`.

## Public interface

`Logo()` and `Nav()`. No props. They do not read a session.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`. Use `components/ui` for new
controls instead of one-off buttons.
