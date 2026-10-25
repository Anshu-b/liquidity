# Demo script

The Alex autopilot studio and its nine-step presenter are retired. Do not open `/demo?presenter=1`
or `/demo?persona=alex` expecting that screen. Both render Jeronimo's $2,400 group dinner for about
10 people at BJ's Restaurant & Brewhouse. They do not 404.

## Routes

| URL                    | Screen                                             |
| ---------------------- | -------------------------------------------------- |
| `/demo`                | Jeronimo's group dinner. This is the default demo. |
| `/demo?present=1`      | The same story. Arrow keys walk the stages.        |
| `/demo?persona=ishayu` | Ishayu's Capital Studio.                           |
| `/demo?studio=ishayu`  | The same Capital Studio screen.                    |
| `/demo?persona=jordan` | Alias. Same Capital Studio screen.                 |
| `/demo?studio=jordan`  | Alias. Same Capital Studio screen.                 |
| `/demo?persona=alex`   | Jeronimo. The Alex studio is gone.                 |
| `/demo?presenter=1`    | Jeronimo. The presenter rail is gone.              |

The Jeronimo header links to Ishayu. It does not link to Alex or a Presentation control.

Before a second take:

```bash
pnpm demo:reset
```

Then reload `/demo`. That command talks to a running dev server. On the in-memory gateway it
discards every session. On a Convex deployment it resets the cookie sessions and does nothing when
the request has no cookie. `pnpm reset-demo` is a different command and still exits 2.

Money on screen comes from the finance engine. Say a figure only after it appears. A fixture
provider row is not a completed sponsor run.

## Ishayu — tuition

**Open:** `/demo?studio=ishayu`. The footer says **Fictional demo**.

**Say:** “Ishayu’s spring tuition is $40,000, due December 23. Checking and the high-yield savings
are reserved, and the brokerage lots are short-term gains. The engine’s chosen cash cost is
$1,873.97 of interest on the existing fictional securities line, because selling the lower-gain lot
would cost $2,112 of illustrative short-term tax. The blend is $1,992.99. Nothing is borrowed.”

**Click:** **Simulate 25% market drop**.

**Say:** “The 25% drop is illustrative, not a live quote. On this seed the stressed ranking sells
that lot at a modeled cash cost of $0, because the haircut wipes out the gain and a loss is not a
cash refund. Borrowing room steps down from $60,000 to $54,375, and the line is still funded at
$1,873.97 but is no longer cheapest.”

**Click:** lock **Tech stock, lot B (stock)**.

**Say:** “Locking that lot after the drop sends the optimizer back to the line, because the other
lot’s tax is still higher than the interest. The home-equity chip says it is not used, and the
details still say a home-equity line is not an existing facility. Cash above reserves is $0, because
checking and savings are already reserved. A confirmed stipend arrives in February, after the
bursar’s date, so it does not pay the bill.”

Do not say the tuition was paid or that the line is safe.

## Fallback when a live provider is down

Leave `LIQUIDITY_PROVIDER_MODE=fixture`, or leave the keys empty. The engine path does not need
them.

- **Claude:** no `ANTHROPIC_API_KEY`. An explanation can still come from `explanationFacts`. Do not
  say the model wrote the dollars.
- **CREAO:** live calls need `CREAO_API_KEY` and `CREAO_AGENT_ID`. There is no baked-in agent id.
  The live URL is `https://agent.creao.ai/api/v1/apps/{CREAO_AGENT_ID}`. A missing id, a 401, or a
  run that does not parse as a recovery stays fixture or failed. Do not say the agent completed.
- **Nessie:** a key alone is not enough. Run `pnpm nessie:seed` and set
  `NESSIE_SEED_IDS_FILE=.nessie-sandbox.json` (or the `NESSIE_ALEX_*` / `NESSIE_JORDAN_*` ids it
  prints). Without those ids, health is `degraded: empty sandbox` and transfers stay on the fixture.
  Say "simulation only."
- **Convex:** if the deployment URL is unset, the demo uses the in-memory gateway. If the URL is set
  and the deployment is down, say that and switch with `LIQUIDITY_CONVEX_DRIVER=memory pnpm dev`. Do
  not pretend the cloud deployment answered.
- **CRS and FHFA:** cut. Those pills stay "Not configured."
- **Market prices:** Alpaca is gated, not cut. Daily bars are volatility-only when
  `LIQUIDITY_ENABLE_LIVE_MARKET_DATA` is on and keys are set. Sale marks stay the scenario seed. Do
  not call a seed mark a live quote.
