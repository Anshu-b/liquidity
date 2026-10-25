# Liquidity Everywhere

Toolbar popup for a hypothetical purchase-impact preview. It does not check out, place an order, or
move money. The website stays three pages. Pairing starts from **Connect Chrome extension** on
`/demo`.

## Install the unpacked extension

The archive for this revision is
[`extension/dist/liquidity-extension.zip`](dist/liquidity-extension.zip). Unzip it, then:

1. Open `chrome://extensions`.
2. Turn on Developer mode.
3. Choose **Load unpacked** and select the unzipped folder, the one that contains `manifest.json`.
4. Pin **Liquidity Everywhere**.

To rebuild that archive from this checkout:

```bash
pnpm install
node scripts/build-extension-zip.mjs
```

The script bundles the extension and writes `extension/dist/liquidity-extension.zip`. It does not
call a zip program. A second run with the same sources writes the same bytes. It packages the
extension source as it is at build time, so a later pairing persona is included on the next run.
`pnpm ext:build` still writes only the unpacked folder. That command clears `extension/dist`,
including the archive, until the zip script runs again. Neither command runs the Next.js build.

## Stable extension id

`extension/manifest.json` includes a public `key`. Chrome derives the same unpacked id from that key
on every machine:

`dbiapegagmglnolinhecelcjklpobnkj`

The private key is not in this repository. Replacing the `key` changes the id. Set the server
allowlist to the origin, not to a secret:

```bash
LIQUIDITY_EXTENSION_ORIGINS=chrome-extension://dbiapegagmglnolinhecelcjklpobnkj
```

An empty allowlist denies every extension origin. A `*` entry is ignored. The value is not a
credential and must not be committed with other real environment values. `.env.example` leaves it
empty.

## Backend

The popup defaults to `https://liquidity-app.biz`. That apex answers on HTTPS.
`https://www.liquidity-app.biz` redirects there and is allowlisted so the redirect can complete.
Calls use the apex, not `www`. If the apex does not answer, production calls use
`https://liquidity-ten-eosin.vercel.app` and the popup says so. **This computer** calls
`http://127.0.0.1:3000` and does not use that fallback. The manifest allows those origins and port
3000 on `localhost` and `127.0.0.1` only. The choice is stored in `chrome.storage.local`. It is not
a secret.

For local pairing, run the site with the memory gateway and the allowlist:

```bash
LIQUIDITY_CONVEX_DRIVER=memory \
LIQUIDITY_EXTENSION_ORIGINS=chrome-extension://dbiapegagmglnolinhecelcjklpobnkj \
pnpm dev
```

Open `http://127.0.0.1:3000/demo` and choose **Connect Chrome extension**. The same control is on
Capital Studio, including `?studio=ishayu`. Type the code into the popup within about five minutes.
The code is single-use. The site popover describes the sample accounts and does not name a persona.
The API `personaId` is still the seeded session. Jeronimo's code opens the sample purchase
workspace, and the popup says paired to Jeronimo's sample workspace. Ishayu's code opens the Capital
Studio books, and the popup says paired to Ishayu. Your situation says paired to Your situation. The
popup then holds a bearer token in `chrome.storage.session` for about one hour. That token can call
purchase impact for that fictional workspace. It cannot call approve, reset, plan, or any other
mutating route.

Production pairing also needs the Convex functions in `convex/extension.ts` on the deployment the
site uses. This package does not deploy them. Until they are pushed, the live pair route fails
instead of inventing a code.

## Permissions

| Permission  | Why it is there                                                                         |
| ----------- | --------------------------------------------------------------------------------------- |
| `activeTab` | Read the tab the person invoked the popup on. Not every site, all the time.             |
| `scripting` | Run the extractor or the one-click price selector after a click.                        |
| `storage`   | Remember the backend choice, the capability, and the in-progress review.                |
| Host access | Call only the Liquidity backends listed above. Shopping sites are not host permissions. |

The extractor reads visible text and JSON-LD. It does not read input values, including card numbers,
CVV, or passwords. It does not send the page to a model.

## Using the popup

1. On the Liquidity demo, open `/demo` and choose **Connect Chrome extension**. The control sits in
   the page footer, beside Developer details.
2. Type that code into the popup within about five minutes. Production uses
   `https://liquidity-app.biz`, or the earlier Vercel address if that host does not answer. **This
   computer** uses `http://127.0.0.1:3000`.
3. Open a product or cart page and click the toolbar icon.
4. Review the merchant, title, and USD amount. Edit them, choose **Select a price**, or type the
   amount. Select a price closes this popup and highlights prices on the page. The next open shows
   the price you clicked, labeled **Picked from page**, and that price is still there if you close
   the popup and open it again. A typed correction replaces the pick and is labeled **Typed in**. A
   typed amount can be previewed even when the page had no detected price. The merchant can be left
   blank. It falls back to the site name.
5. Choose how you would pay at checkout, a checking debit or a credit card, and click **Preview this
   purchase**.

The screen always shows: **Hypothetical preview — no money moved or purchase placed.** The preview
does not buy, transfer, or sell anything. It does not read login, card, address, CVV, or password
fields.

Preview calls `POST /api/purchase-impact`. The result answers three questions: can I afford this,
what is the recommended way to pay, and when does money move. For a card, checkout and the later
source of funds are separate: available credit is what changes now, checking does not, and the
charge becomes a bill on a later statement. The popup does not call that preview safe or funded
unless the server marks a plan feasible. The chart, the cash figure, bills, and notes sit under
**Evidence**. A body that does not match the current purchase-impact fields is an error. Extra
fields are ignored unless they are a recognized comparison. Closing the popup and opening it again
restores the review for this tab and this URL. It does not send another analysis, and it does not
keep another tab's product.

## What is not in the client

No API keys, no demo cookie, and no Convex deploy key. The demo cookie is HttpOnly on the website.
The extension sees only the pairing code the person types and the bearer token the complete route
returns once.
