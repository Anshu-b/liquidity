# `app`

Next.js App Router shell. The only pages are `/`, `/demo`, and `/how-built`.

## Owns

- `layout.tsx` — fonts, skip link, `Nav`, the fictional-demo footer. Shared. The main element is
  full width so each page can set its own measure. The disclaimer stays here.
- `globals.css` — design tokens. Shared.
- `page.tsx`, `demo/page.tsx`, `how-built/page.tsx` — the three product routes. Agent C owns the
  content. `/demo` passes fixtures into the client shell. It does not fetch.

## Public interface

The three URLs above. There is no other route. Pages are server components. They import
`components/ui` and, on `/demo`, `@/lib/demo`. They do not fetch.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`. Do not add `app/api/*/route.ts`
in a UI pull request. Agent E owns route handlers. See `app/api/README.md`.
