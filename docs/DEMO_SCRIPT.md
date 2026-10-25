# Demo script

The Alex autopilot studio and its nine-step presenter are retired. Do not open `/demo?presenter=1`
or `/demo?persona=alex` expecting that screen. Both render Jeronimo's $2,400 group dinner for about
10 people at BJ's Restaurant & Brewhouse. They do not 404.

## Routes

| URL                    | Screen                                             |
| ---------------------- | -------------------------------------------------- |
| `/demo`                | Jeronimo's group dinner. This is the default demo. |
| `/demo?present=1`      | The same story. Arrow keys walk the stages.        |
| `/demo?persona=jordan` | Capital Studio.                                    |
| `/demo?studio=jordan`  | Capital Studio. This query is the alias.           |
| `/demo?persona=alex`   | Jeronimo. The Alex studio is gone.                 |
| `/demo?presenter=1`    | Jeronimo. The presenter rail is gone.              |

`?studio=ishayu` is the Capital Studio persona another change is introducing. `?studio=custom` is
the "Your situation" sandbox another change is introducing. This branch does not build those
screens. Until those branches land, an unknown `studio` value renders Jeronimo.

The Jeronimo header links to Jordan. It does not link to Alex or a Presentation control.

Before a second take:

```bash
pnpm demo:reset
```

Then reload `/demo`. That command talks to a running dev server. On the in-memory gateway it
discards every session. On a Convex deployment it resets the cookie sessions and does nothing when
the request has no cookie. `pnpm reset-demo` is a different command and still exits 2.

Money on screen comes from the finance engine. Say a figure only after it appears. A fixture
provider row is not a completed sponsor run.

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
