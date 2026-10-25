# `components/landing`

The `/` page. Fraunces is used for the hero headline and the closing line. Everything else is DM
Sans. The page does not import the demo shell.

## Figma map

Frame 01, top to bottom:

| Band                                 | Component           |
| ------------------------------------ | ------------------- |
| Hero and the obligation illustration | `Hero.tsx`          |
| How it works, three steps            | `WorkflowStory.tsx` |
| Month-to-month and major purchase    | `ScenarioCards.tsx` |
| Safety by design                     | `TrustSection.tsx`  |
| Designed for, plus FAQ               | `AudienceFaq.tsx`   |
| Mint closing band                    | `ClosingCta.tsx`    |
| Wordmark and disclaimer              | `Footer.tsx`        |

The header is `components/brand/Nav`, not a landing component. It links Product and How it works to
the anchors on this page.

## Props

`app/page.tsx` reads the Alex and Jordan fixtures and passes plain numbers.

`Hero` takes `HeroFigures`: checking, savings, savings floor, paycheck, paycheck label, statement.
The card is captioned as an illustration. It is not a live ledger.

`ScenarioCards` takes `ScenarioFacts`: Jeronimo's invested balance and dinner amount, plus Jordan's
need, horizon, and APR label. The APR string is formatted in `format.ts` from the decimal rate. Do
not pass `9.5` when the oracle says `0.095`. The cards link to `/demo` and `/demo?studio=jordan`.
The eyebrow is "Try it". A line under the cards links to the judge sandbox at `/demo?studio=custom`.

`WorkflowStory`, `TrustSection`, `AudienceFaq`, `ClosingCta`, and `Footer` take no props. Their copy
is the plan's product story, not a balance.

## Adding or removing a section

Add a component, render it from `app/page.tsx` in the order you want, and give the section an `id`
if the header should link to it. Update `components/brand/Nav.tsx` when the anchor changes. Removing
a section means deleting the render and the nav link that pointed at it. Do not leave a link to a
missing id.

If a new section shows money, pass cents from the page. Format them with `formatIllustrationUsd` so
a whole dollar omits `.00`. Do not type a dollar amount into the component.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`. Do not put sponsor logos on this
page. Sponsor status lives on `/how-built`.
