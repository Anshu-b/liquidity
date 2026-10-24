# `components/brand`

Shell chrome shared by the marketing pages. The demo hides this header and draws its own sidebar.

## Owns

- `Logo.tsx` — wordmark and a small mark. `tone` is `ink` (default) or `inverse` for the dark
  sidebar. Fraunces is not used. The link is `/`.
- `Nav.tsx` — sticky header. Links: Product (`/#product`), How it works (`/#how-it-works`), How we
  built it (`/how-built`), and Try demo (`/demo`). On `/demo` the component returns null so the
  product shell can use the top of the viewport. There is no login link. Below the `md` breakpoint
  the links sit in a `details` menu.

## Public interface

`Logo({ tone? })` and `Nav()`. `Nav` reads the pathname. It does not read a session.

## Adding a link

Add it to the `LINKS` array in `Nav.tsx`. Keep Try demo as a `ButtonLink`. If the demo should show
this header again, remove the early return. The demo layout assumes the header is absent.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`.
