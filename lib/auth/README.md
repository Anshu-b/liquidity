# `lib/auth`

Session cookie and optional Auth0. Agent E implements the bodies. The stubs throw so a missing
implementation cannot look like a logged-in user.

## Owns

| Export                                 | Contract                                                     |
| -------------------------------------- | ------------------------------------------------------------ |
| `DEMO_COOKIE_NAME`                     | `liquidity_demo`                                             |
| `DEMO_SESSION_TTL_MS`                  | 24 hours                                                     |
| `issueDemoSession`                     | CSPRNG id and secret. Not implemented.                       |
| `verifyDemoScope`                      | Compare the cookie to the stored hash. Not implemented.      |
| `isAuth0Configured`, `startAuth0Login` | Optional. Not implemented. Must not sit in front of `/demo`. |

## Public interface

Those exports. The stored Convex field is the SHA-256 of the secret, never the secret.
`IssuedDemoSession` carries the secret only in memory on the server that sets the cookie.

## Must not import

React components, `lib/finance`, `lib/demo`, provider SDKs. This module may import `@/lib/contracts`
and, when implemented, a hash function. It does not decide whether a funding plan is feasible.
