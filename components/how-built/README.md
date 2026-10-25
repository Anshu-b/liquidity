# `components/how-built`

The `/how-built` page. Two parts, in this order: how a decision is made, then one card per product
this repository actually uses. There is no Figma frame for this page. Headlines use Fraunces. Body
copy uses DM Sans. Colors stay the canvas, ink, forest, and copper tokens.

## What each file is

| File                      | What it shows                                                                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ArchitectureSection.tsx` | Surfaces, Next.js routes, `optimizeFunding`, and Convex, plus the four engine steps and the demo call sites. The demos named there are Jeronimo, Ishayu, and Your situation. |
| `SponsorCard.tsx`         | Logo, why, fit, where, and a one-line tradeoff. The accent rail is not painted onto the logo.                                                                                |
| `sponsors.ts`             | The six products. Claude, CREAO, Convex, Capital One Nessie, Alpaca, and Figma.                                                                                              |
| `Reveal.tsx`              | Slide only. Opacity stays 1, and a noscript rule clears the offset when JavaScript is off. `prefers-reduced-motion` skips the slide.                                         |

Logos live in `public/sponsors/`. Claude and Convex are the simple-icons marks filled with the
catalog brand hex (`#D97757`, `#EE342F`). CREAO is the light wordmark from the CREAO docs. Capital
One is the Wikimedia Commons wordmark, original red and navy. Alpaca is `01-primary` from Alpaca's
press kit, for light backgrounds. Figma is the five-color Wikimedia mark. Do not recolor them.

## Adding or removing a product

Add a row in `sponsors.ts` only when a call site or a design file exists in this repo. Render order
is the array order. Keep the architecture section first and the product list second. Do not add a
status grid, a source legend, or a product that is only named in the plan.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`. Do not pass a secret, a key, or a raw
provider body into a prop.
