# Liquidity Everywhere

Phase 4 adds a Manifest V3 popup, a page extractor, and a pairing flow. The website remains `/`,
`/demo`, and `/how-built`. **Connect Chrome extension** on `/demo` is `ExtensionConnect` on the
Jeronimo footer and the Capital Studio header, not a new route. A sandbox mounts the same component.

The popup is hypothetical. Copy on the popup says no money moved and no purchase was placed.
`executionEnabled` is unchanged. A capability cannot approve a plan or post a transfer.

## Build

`extension/` has its own TypeScript program and an esbuild script.

```bash
pnpm ext:build
```

That writes an unpacked folder at `extension/dist` (popup bundle, page scripts, manifest, icons).
`node scripts/build-extension-zip.mjs` (`pnpm ext:zip`) runs that build and writes
`extension/dist/liquidity-extension.zip`. The archive is committed. A second run with the same
sources writes the same bytes. The script packages the extension source as it stands, so a later
pairing persona is included on the next run. Install steps are in `extension/README.md`.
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
   JSON object embedded in the page), and the main customer-price container
   (`[data-testid='customer-price']`, `.priceView-customer-price`, or `.priceView-hero-price`).
   Dollars and cents split across child spans are composed, including the `span[aria-hidden='true']`
   Best Buy uses for the visible price. That aria-hidden exception is only inside that container.
   The generic text walk still skips `aria-hidden` (decision 99). Integer Shopify `price` values are
   cents. Meta and itemprop values are dollars. Script text is parsed. It is not evaluated, and the
   extractor does not fetch the product URL. One structured amount wins over other visible prices. A
   labeled total (score 80 or higher) of a different amount still wins, so a cart subtotal is not
   replaced by a line price. Structured amounts that disagree produce no draft.
3. Visible text, used when no structured price is usable. Labels rank a final total above an
   estimated total, a subtotal, a sale price, a generic price, and an unlabeled amount. A monthly or
   "payments of" figure is ineligible, including a `$37.42` whose next sibling is `/mo`. A price
   range such as `$333.99 - $449.00` is ineligible. A crossed-out or was price (`s`, `del`,
   line-through, `price-was`, or an MSRP-style class) is ineligible, and a trade-in or open-box
   amount is demoted. A JSON-LD amount that matches a crossed-out price is demoted. "More than one
   price is visible" is reported only in this case, when the visible prices disagree.
4. Click-to-select and a typed amount. Those are `user_selected` and `manual`. Select a price closes
   the popup and highlights the nearest price container, not each inner span. A click on a split
   price composes that container's text. The pick is stored in `chrome.storage.session` and shown
   the next time the popup opens. The origin used for a typed amount is the active tab URL,
   including when extraction found nothing. When no price is grounded, the merchant field is still
   the tab hostname (`bestbuy.com`) and the product field is `og:title`, or `document.title` when
   that meta tag is missing. A trailing store suffix such as ` - Best Buy` is removed when it
   matches `og:site_name` or the hostname. A color suffix such as ` - Black` stays. The person can
   edit the review before Analyze. Drafts are stored by tab id and page URL. Read this page replaces
   the previous review.

Amounts are integer cents. Parsing does not use binary floating-point division. Currency other than
USD is not converted. Mixed currencies and two close unlabeled prices produce no draft. The page URL
is reduced to its origin. The scenario date is the UTC calendar day (decision 101).

Form controls are skipped. The extractor does not read `.value`, so a card number, CVV, password,
login, email, or address input cannot become the purchase. The ignored-fields warning is included
once. Titles reject a run of 13 or more digits. Inline hiding and `hidden` / `aria-hidden` are
skipped for the generic text walk. A stylesheet class that hides text without an inline style is not
detected (decision 99). The review step is mandatory either way.

Fixtures for T12–T17, T27, and T30 live in `extension/fixtures`, plus sanitized `nike-like.html`,
`shopify-like.html`, and `bestbuy-like.html`. The Best Buy fixture includes the Oct 25 retest: a
split `$449.00`, financing, a trade-in, a range, and a was price.
`tests/unit/extension/extract.test.ts` loads them with jsdom.

## Pairing

The demo cookie stays on the website. The extension never sees it.

| Route                               | Auth                                                                             | Result                                                        |
| ----------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `POST /api/extension/pair/start`    | Demo cookie, or `{ screen }` which opens the mapped seed. A bearer token is 403. | Single-use code, about 5 minutes. No token in the body.       |
| `POST /api/extension/pair/complete` | Allowlisted `Origin`. No cookie.                                                 | Bearer token once, about 60 minutes, scope `purchase_impact`. |
| `POST /api/extension/disconnect`    | That bearer token and the same origin.                                           | Revokes the capability.                                       |
| `POST /api/purchase-impact`         | Cookie or bearer. Bearer does not fall through.                                  | `PurchaseImpactResult`. No workspace write.                   |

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

The popup's production origin is `https://liquidity-app.biz`. `https://www.liquidity-app.biz` is
allowlisted because it redirects to that apex. If the apex does not answer, calls use
`https://liquidity-ten-eosin.vercel.app`. Localhost does not. Decision 123.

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

The popup sends the reviewed draft and the checkout method. The result leads with three questions:
can I afford this, the recommended way to pay, and when money moves. Evidence (the cash figure, the
protected-cash chart, bills, and notes) is collapsed. Reason codes are sentences. A card checkout is
not described as the source of funds: checking is unchanged today, the charge becomes a later bill,
and a recommended way to cover that bill is shown only when the server sends one. The decision does
not say safe, funded, or approved unless a non-conditional plan is feasible. The current
`purchaseImpactResultSchema` body still parses. Extra fields do not by themselves make the body an
error. A recognized `strategyComparison` or `fundingAnalysis` can replace the recommendation
sentence. `fundingAnalysis` wins when both parse. Its `debug` block is not shown. The matrix is
`docs/extension-test-matrix.md`.

A price chosen with **Select a price** is written to the tab draft before the pending selection is
cleared. Reopening the popup shows that amount and **Picked from page**. Editing the amount replaces
it with a typed draft. The overlay still does not buy the item.

`safeToSpend` is `assessSafeToSpend` on the workspace before the draft and after it. Null means
verified checking data is missing. The search does not return a negative. For a checking debit that
was applied, whose after figure is `0`, and whose amount is greater than the before figure, the
purchase-impact `afterCents` is `beforeCents - amountCents`. That negative is how far the debit
exceeds the cash set aside for bills. It is not a forecast balance, and the verdict says the debit
is more than that cash. A credit card does not use that signed gap. The popup says checking is
unchanged today, shows the issued statement and the payable date, and says plainly when available
credit is not on file. Changing the modeled method clears the previous result so a card preview
cannot keep debit figures. The field rules are `docs/scenario-evaluator.md` and decision 121.

### What Alex's $291.00 means

Alex's baseline safe to spend is **$291.00** (`29100` cents). Decision 42 and
`lib/finance/README.md` derive it: confirmed savings above the $2,000 floor are $4,000, and the
protected lane, which ignores the unverified paycheck, needs $3,709. `$4,000 − $3,709 = $291`. The
same search fills `safeToSpend.beforeCents` on purchase impact. A $100 checking debit that the
search can still absorb becomes **$191.00** (`19100` cents). That pair is not the lowest protected
closing balance, and it is not the on-time savings transfer of **$1,519** (`151900` cents) or the
delayed transfer of **$3,709** (`370900` cents).

A paycheck delay does not change the $291 figure, because safe to spend never counted that paycheck.
`infeasibilityReasons` can therefore read `safe to spend before 29100 cents after 29100 cents` when
the only change is that delay. Those cents are the protected search. The $1,519 and $3,709 totals
are the plan's savings transfers. The oracles are unchanged.

`incrementalFundingNeededCents` is the extra non-checking funding the hypothetical plan raises. For
the $100 debit it is `10000`: the buffered rent transfer goes from $625 to $725, and the later $894
transfer stays. `firstPotentialShortfallOn` is the first day the **unfunded** with-purchase lane
closes under the checking floor. For Alex that day is `2026-10-29`, and it is the same day with no
purchase. Unfunded checking that morning is $375 ($625 under the $1,000 floor) before the debit and
$275 after it. The funded baseline forecast is still at the $1,000 floor that day. The protected
lane of that funded plan goes short later, on `2026-11-03`, because the paycheck is unverified.

The popup does not recompute any of this. When the debit equals the extra funding, safe to spend
stays at or above zero, and the funded baseline still clears the shortfall date, the sentence is:
the unfunded forecast is short on that day, the purchase adds its amount to that gap, and the cash
set aside for bills still covers the debit. When the funded baseline is already negative or in
breach on or before that date, the sentence says the forecast is already short and the purchase adds
to the gap. The timeline still plots protected cash from the returned forecasts. The solid line is
the funded baseline. The dashed line is the unfunded with-purchase lane.

## Tests

`pnpm test` includes `tests/unit/extension`. Those tests are fast and use the in-memory gateway.
They are not a live Chrome session and not a provider pass. `pnpm verify` does not need a browser.

## Cuts

Recorded in `docs/feature-cut-log.md`: no side panel and no merchant crawl. Select a price uses an
in-page highlight after the popup closes. It does not add the item to a cart. `GET /api/activity`
stays the route from PR #17.
