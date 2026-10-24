# `components/ui`

Shared primitives. Agent C composes these. A feature pull request does not restyle them with new hex
colors.

## Owns

| Export        | Props                                                               | Behavior                                                                                                           |
| ------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `Button`      | `variant` `primary` \| `secondary` \| `danger`, native button props | `<button type="button">` unless `type` is set.                                                                     |
| `ButtonLink`  | `href`, `variant`, `children`                                       | A real link with the same look. Use this for navigation.                                                           |
| `Card`        | `eyebrow`, `title`, `children`                                      | White surface, 1px `--line` border, 16px radius, no shadow.                                                        |
| `Badge`       | `tone` `neutral` \| `positive` \| `risk` \| `danger`                | Text is required. Color repeats the tone.                                                                          |
| `MoneyAmount` | `amountCents`, optional `label`                                     | Renders `formatUsd`. `value` on the `<data>` element is integer cents. Throws if the amount is not a safe integer. |
| `StatusPill`  | `label`, `tone`, optional `detail`                                  | The label is the status.                                                                                           |

Import from `@/components/ui`.

## Public interface

The exports above. Tokens come from `app/globals.css`: `--canvas`, `--ink`, `--forest`, `--mint`,
`--copper`, `--surface`, `--line`, `--muted`, `--error`. Tailwind utilities use the same names
(`bg-canvas`, `text-forest`).

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`. `MoneyAmount` may import
`@/lib/contracts` for `cents` and `formatUsd`.
