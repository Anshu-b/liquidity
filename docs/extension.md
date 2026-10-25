# Liquidity Everywhere

Phase 4 adds a Manifest V3 popup, a page extractor, and a pairing flow. The website remains `/`,
`/demo`, and `/how-built`. **Connect Chrome extension** on `/demo` is a control on the existing demo
shell, not a new route.

The popup is hypothetical. Copy on the popup says no money moved and no purchase was placed.
`executionEnabled` is unchanged. A capability cannot approve a plan or post a transfer.

## Build

`extension/` has its own TypeScript program and an esbuild script.

```bash
pnpm ext:build
```

That writes an unpacked folder at `extension/dist` (popup bundle, page scripts, manifest, icons).
`pnpm typecheck` runs `tsc --noEmit` for the Next app and `tsc -p extension`. The root
`tsconfig.json` excludes `extension/` so the Next program does not compile the popup. `next build`
does not bundle the extension. Install steps, the stable id, and the permission rationale are in
`extension/README.md`.

The unpacked id for the committed public key is `dbiapegagmglnolinhecelcjklpobnkj`. Decision 95.

## Extraction

`extension/src/extract` turns a document into a `PurchaseDraft` or into no draft.

1. JSON-LD `Product` / `Offer` / `AggregateOffer`, including a product inside an `ItemList`.
   Free-floating offers that are not on a product are ignored. Several variant prices, or an
   aggregate low price that is not the high price, cannot win on their own.
2. Other structured prices already in the page: `og:price:amount` and `product:price:amount`,
   `itemprop=price`, a Shopify `ShopifyAnalytics.meta.product` object (or a `/products/<handle>.js`
   JSON object embedded in the page), and a customer-price block whose dollars and cents are split
   across spans. Integer Shopify `price` values are cents. Meta and itemprop values are dollars.
   Script text is parsed. It is not evaluated, and the extractor does not fetch the product URL. One
   structured amount wins over other visible prices. A labeled total (score 80 or higher) of a
   different amount still wins, so a cart subtotal is not replaced by a line price. Structured
   amounts that disagree produce no draft.
3. Visible text, used when no structured price is usable. Labels rank a final total above an
   estimated total, a subtotal, a sale price, a generic price, and an unlabeled amount. A monthly or
   "payments of" figure is ineligible. A crossed-out price (`s`, `del`, line-through, or an
   MSRP-style class) is ineligible, and a JSON-LD amount that matches it is demoted. "More than one
   price is visible" is reported only in this case, when the visible prices disagree.
4. Click-to-select and a typed amount. Those are `user_selected` and `manual`. Select a price closes
   the popup and highlights price-like elements in the page. The pick is stored in
   `chrome.storage.session` and shown the next time the popup opens. The origin used for a typed
   amount is the active tab URL, including when extraction found nothing. The person can edit the
   review before Analyze. Drafts are stored by tab id and page URL. Read this page replaces the
   previous review.

Amounts are integer cents. Parsing does not use binary floating-point division. Currency other than
USD is not converted. Mixed currencies and two close unlabeled prices produce no draft. The page URL
is reduced to its origin. The scenario date is the UTC calendar day (decision 101).

Form controls are skipped. The extractor does not read `.value`, so a card number, CVV, password,
login, email, or address input cannot become the purchase. The ignored-fields warning is included
once. Titles reject a run of 13 or more digits. Inline hiding and `hidden` / `aria-hidden` are
skipped for the generic text walk. A stylesheet class that hides text without an inline style is not
detected (decision 99). The review step is mandatory either way.

Fixtures for T12–T17, T27, and T30 live in `extension/fixtures`, plus sanitized `nike-like.html`,
`shopify-like.html`, and `bestbuy-like.html` from the Oct 24 Chrome pass.
`tests/unit/extension/extract.test.ts` loads them with jsdom.

## Pairing

The demo cookie stays on the website. The extension never sees it.

| Route                               | Auth                                            | Result                                                        |
| ----------------------------------- | ----------------------------------------------- | ------------------------------------------------------------- |
| `POST /api/extension/pair/start`    | Demo cookie. A bearer token is 403.             | Single-use code, about 5 minutes. No token in the body.       |
| `POST /api/extension/pair/complete` | Allowlisted `Origin`. No cookie.                | Bearer token once, about 60 minutes, scope `purchase_impact`. |
| `POST /api/extension/disconnect`    | That bearer token and the same origin.          | Revokes the capability.                                       |
| `POST /api/purchase-impact`         | Cookie or bearer. Bearer does not fall through. | `PurchaseImpactResult`. No workspace write.                   |

Convex tables `extensionPairingCodes`, `extensionCapabilities`, and `extensionRateHits` are
additive. Rows store hashes. Audit events are `extension_pairing_started`, `extension_paired`, and
`extension_disconnected`. They do not include the code, the token, or the origin, and they do not
bump `snapshotVersion`.

`LIQUIDITY_EXTENSION_ORIGINS` is the HTTP allowlist (decision 96). CORS never uses `*`. Any bearer
token on an existing mutating route is 403 before the handler reads the cookie or writes (decision
91). Tests T21–T23 and T28 cover replay, expiry, the 403 wall, revocation, and a second impact call
that does not change the workspace.

The complete mutation on Convex checks that the origin looks like `chrome-extension://` plus 32
characters. It does not read the env allowlist. Direct use of that mutation is outside the Next
boundary (decision 96). Shipping the live site still requires the owner to push these functions.
This change does not deploy.

## Purchase impact

`POST /api/purchase-impact` checks the caller, validates `purchaseImpactRequestSchema`, and calls
`evaluateScenarioImpact` then `toPurchaseImpactResult`. `paymentMethod: "checking"` is an immediate
debit. `credit_card` leaves checking on the purchase date and keeps an issued statement amount
unchanged; the new repayment is later. An omitted method does not move cash. The engine horizon is
60 days. Thirty previews per session per 10 seconds return `429`. The counter is in memory and is
not a workspace write.

The bearer path reads the workspace with `readPurchaseImpactWorkspace`. That query checks the
capability and does not return the demo session secret. Recorded scenario events are applied, so a
payroll delay already stored on the paired session is in the preview. The route does not call a
provider. A `not_configured` provider stays that way, and the forecast still comes from the stored
snapshot.

`GET /api/activity` is already on main from PR #17. This change does not edit it. An extension
bearer stays `403` on that route.

The popup sends the reviewed draft and the modeled payment method. It shows the verdict,
`safeToSpend.beforeCents` and `safeToSpend.afterCents` from the response, the timeline of protected
cash (labeled as protected cash, not as safe to spend), reasons in plain sentences, and
**Hypothetical preview — no money moved or purchase placed.** A non-matching body is an error. The
matrix is `docs/extension-test-matrix.md`.

`safeToSpend` is `assessSafeToSpend` on the workspace before the draft and after it. Null means
verified checking data is missing. The search does not return a negative. For a checking debit that
was applied, whose after figure is `0`, and whose amount is greater than the before figure, the
purchase-impact `afterCents` is `beforeCents - amountCents`. That negative is how far the debit
exceeds protected safe to spend. It is not a forecast balance, and the verdict says the purchase
would cause a shortfall. A credit card does not use that signed gap. The popup says checking is
unchanged today, shows the issued statement and the payable date, and says plainly when available
credit is not on file. Changing the modeled method clears the previous result so a card preview
cannot keep debit figures. The field rules are `docs/scenario-evaluator.md` and decision 121.

## Tests

`pnpm test` includes `tests/unit/extension`. Those tests are fast and use the in-memory gateway.
They are not a live Chrome session and not a provider pass. `pnpm verify` does not need a browser.

## Cuts

Recorded in `docs/feature-cut-log.md`: no side panel and no merchant crawl. Select a price uses an
in-page highlight after the popup closes. It does not add the item to a cart. `GET /api/activity`
stays the route from PR #17.
