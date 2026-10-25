# Feature cut log

Cuts that keep the demo honest. A missing integration is named here instead of being simulated.

## Extension (Phase 4)

- The surface is a toolbar popup. A side panel and an in-page overlay are not built.
- `POST /api/purchase-impact` returns `501 NOT_IMPLEMENTED`. The evaluator can build a
  `PurchaseImpactResult` with `toPurchaseImpactResult`. This phase does not call it from the route,
  and the popup does not show a sample forecast.
- The extractor does not crawl a catalog and does not send page text to a model.
- Stylesheet-only hiding (a class with no inline style) is not detected. The person reviews the
  amount. See decision 99.
- The new Convex pairing functions are in the repo and are not deployed by this change. A live host
  that has not received them fails the pair routes instead of issuing a stand-in code.
- Extension tests are jsdom and the in-memory gateway. They are not a live Chrome or sponsor pass.

## Scenario preview

| Item                        | Decision           | Why                                                                                                                                    |
| --------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Phases 3 and 5              | Not in this change | Explainability and activity replay belong to the other agents.                                                                         |
| `reasonCode` on candidates  | Not added          | Feature C owns that field. Purchase-impact summaries omit it.                                                                          |
| Horizon values `7` and `30` | Slice only         | `HorizonDays` stays `60 \| 180`. A new enum member would be a stored-contract change.                                                  |
| Card cycle of 30 days       | Estimated          | Alex has no statement close date. The next due date is labeled estimated. A missing due date stays unknown.                            |
| Presenter steps             | Unchanged          | The lab is collapsed. The nine-step path is not extended.                                                                              |
| Purchase-impact route       | Stays 501          | `evaluateScenarioImpact` accepts `PurchaseDraft` and `toPurchaseImpactResult` fills the extension schema. The route is not wired here. |
| Chart before the lab opens  | CashForecast       | Presenter mode does not wait on a second forecast. The three-lane chart replaces that cell after the first preview.                    |
| Lab on Activity and Ask     | Not mounted        | The panel is on Autopilot and Capital Studio, which already hold the money.                                                            |
| Save scenario               | Not added          | A draft must not write. Reset requests the seed preview again.                                                                         |
| Purchase slider             | Not added          | Feature E owns the purchase review. The evaluator accepts `PurchaseDraft` and does not add a lab control for it.                       |
