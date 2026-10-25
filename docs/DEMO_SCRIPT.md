# Demo script

Spoken path for a 90-second judge demo. Open `http://127.0.0.1:3000/demo?presenter=1` after
`pnpm dev`. The step bar advances with **Next step**, **→**, or **Space**. **←** goes back without
undoing a scenario. **]** shows or hides the bar. **R** resets the persona on screen.

Before a second take:

```bash
pnpm demo:reset
```

Then reload `/demo?presenter=1`. That command talks to a running dev server. On the in-memory
gateway it discards every session. On a Convex deployment it resets the cookie sessions and does
nothing when the request has no cookie. `pnpm reset-demo` is a different command and still exits 2.

Money on screen comes from `optimizeFunding`. Say the figures only after they appear. A fixture
provider row is not a completed sponsor run.

## 0:00–0:12 — Alex, then the miss

**Click:** the page is already on Autopilot, Scenario A. If the bar is on step 1, press **Next
step** once. That is **Stress test → Delay paycheck by 8 days**.

**Say:** “Alex’s card is due November 5. The conditional plan funds the bills from checking and
savings and moves $1,519, as long as the October 30 paycheck arrives. Watch what happens when it
doesn’t.”

**Sponsor:** Convex holds the session. The delay is `POST /api/scenarios`, not a hardcoded slide.

## 0:12–0:30 — The new number

**Click:** wait until the funding total reads **$3,709.00**. The bar’s next beat is “Replan ·
$3,709”. The total stays unpublished while the engine is running.

**Say:** “Same optimizer. Payroll is now November 7, so the old plan depended on cash that is not
there. Watch the savings figure count from $1,519 to $3,709. Rent, utilities, and the statement stay
covered. The $1,000 checking floor and the $2,000 savings floor still hold. Safe to spend on Alex
stays the protected-lane figure, $291.”

**Sponsor:** the number is TypeScript, not the model.

## 0:30–0:50 — Investigation, no posted money

**Click:** **Next step** opens the approval drawer.

**Say:** “CREAO is investigating the broken plan. That chip is not a completed agent run unless the
row says provenance live and the run actually finished. Claude can explain. Neither one can approve,
and nothing is posted.”

**Sponsor:** Anthropic is the explanation. CREAO is the recovery investigator. Both stay labeled
fixture when their keys are absent.

## 0:50–1:10 — Approve

**Click:** **Next step** approves plan v2. Then **Next step** opens Activity.

**Say:** “Approval checks the snapshot version and writes an audit row. Execution is withheld.
You’ll see NESSIE_NOT_CONFIGURED, not a sandbox post. Capital One’s Nessie only counts after a live
transfer returns a provider reference. We don’t have that on this pass, so the ledger stays
simulated.”

**Sponsor:** Convex stores the audit. Nessie is honest about being unconfigured or degraded.

## 1:10–1:30 — Ishayu

**Click:** **Next step** switches to Scenario B. **Next step** runs **Simulate 25% market drop**.
**Next step** leaves you on the HELOC line and safe to spend. Do not add a click. `?studio=ishayu`
and `?persona=ishayu` open the same screen. `?studio=jordan` and `?persona=jordan` stay as aliases.

**Say:** “Ishayu’s spring tuition is $40,000, due December 23. Checking and the high-yield savings
are reserved, and the brokerage lots are short-term gains. The engine’s chosen cash cost is
$1,873.97 of interest on the existing fictional securities line, because selling the lower-gain lot
would cost $2,112 of illustrative short-term tax. The blend is $1,992.99. Nothing is borrowed. The
25% drop is illustrative, not a live quote. On this seed the stressed ranking sells that lot at a
modeled cash cost of $0, because the haircut wipes out the gain and a loss is not a cash refund.
Borrowing room steps down from $60,000 to $54,375, and the line is still funded at $1,873.97 but is
no longer cheapest. Locking that lot after the drop sends the optimizer back to the line, because
the other lot’s tax is still higher than the interest. Home equity says ‘Not an existing
facility—requires application’ and stays out of the ranking. Safe to spend is the protected lane. On
this seed that figure is $0, because verified cash is already reserved. A confirmed stipend arrives
in February, after the bursar’s date, so it does not pay the bill. Hyphenate’s ask is the moment the
plan breaks and a person still has to approve. Microsoft’s interest is the same audit: what changed,
who allowed it, and what was refused.”

**Sponsor glance:**

| Sponsor              | What they should see                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anthropic            | Ask why, provenance fixture or live. The answer is not a new funding plan                                                                               |
| CREAO                | “CREAO investigating” and “not a completed agent run” unless a live run finished                                                                        |
| Convex               | Session, plan version, and the audit rows surviving a refresh                                                                                           |
| Capital One / Nessie | Not configured when no key is set, or `degraded: empty sandbox`. Live only with a real acknowledgement. Never “sandbox posted” without a live reference |
| Hyphenate            | The paycheck miss, the replan, and the human approval                                                                                                   |
| Microsoft            | The append-only activity log and the withheld execution                                                                                                 |

## Fallback when a live provider is down

Leave `LIQUIDITY_PROVIDER_MODE=fixture`, or leave the keys empty. The engine path does not need
them.

- **Claude:** no `ANTHROPIC_API_KEY`. Ask why still answers from `explanationFacts`. The title says
  fixture. Do not say the model wrote the dollars.
- **CREAO:** live calls need `CREAO_API_KEY` and `CREAO_AGENT_ID`. There is no baked-in agent id.
  The live URL is `https://agent.creao.ai/api/v1/apps/{CREAO_AGENT_ID}`. A missing id, a 401, or a
  run that does not parse as a recovery stays fixture or failed. Keep the approval moving. Do not
  say the agent completed.
- **Nessie:** a key alone is not enough. Run `pnpm nessie:seed` and set
  `NESSIE_SEED_IDS_FILE=.nessie-sandbox.json` (or the `NESSIE_ALEX_*` / `NESSIE_JORDAN_*` ids it
  prints). Without those ids, health is `degraded: empty sandbox` and transfers stay on the fixture.
  Say “simulation only.”
- **Convex:** if the deployment URL is unset, the demo uses the in-memory gateway and the source
  line says so. If the URL is set and the deployment is down, say that and switch with
  `LIQUIDITY_CONVEX_DRIVER=memory pnpm dev`. Do not pretend the cloud deployment answered.
- **CRS and FHFA:** cut. Those pills stay “Not configured.”
- **Market prices:** Alpaca is gated, not cut. Daily bars are volatility-only when
  `LIQUIDITY_ENABLE_LIVE_MARKET_DATA` is on and keys are set. Sale marks stay the scenario seed. Do
  not call a seed mark a live quote.

The offline fixture banner (“finance engine session did not open”) means the route failed. Those
totals are the oracle. Start the story over once `/demo` shows “Finance engine.”
