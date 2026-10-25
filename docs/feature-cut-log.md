# Feature cut log

Cuts that keep the demo honest. A missing integration is named here instead of being simulated.

## Extension (Phase 4)

- The surface is a toolbar popup. A side panel is not built. Select a price closes the popup and
  highlights price-like elements on the page. That highlight does not add the item to a cart.
- `POST /api/purchase-impact` returns the evaluator's `PurchaseImpactResult`. It does not store a
  plan or call a provider. `GET /api/activity` stays the route from PR #17.
- The extractor does not crawl a catalog and does not send page text to a model.
- Stylesheet-only hiding (a class with no inline style) is not detected. The person reviews the
  amount. See decision 99.
- The new Convex pairing functions are in the repo and are not deployed by this change. A live host
  that has not received them fails the pair routes instead of issuing a stand-in code.
- Extension tests are jsdom and the in-memory gateway. They are not a live Chrome or sponsor pass.

## Scenario preview

| Item                        | Decision     | Why                                                                                                                 |
| --------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------- |
| Activity feed               | Unchanged    | `GET /api/activity` landed in PR #17. Purchase impact does not edit that route.                                     |
| `reasonCode` on candidates  | Not added    | Feature C owns that field. Purchase-impact summaries omit it.                                                       |
| Horizon values `7` and `30` | Slice only   | `HorizonDays` stays `60 \| 180`. A new enum member would be a stored-contract change.                               |
| Card cycle of 30 days       | Estimated    | Alex has no statement close date. The next due date is labeled estimated. A missing due date stays unknown.         |
| Presenter steps             | Unchanged    | The lab is collapsed. The nine-step path is not extended.                                                           |
| Purchase-impact route       | Wired        | `POST /api/purchase-impact` calls `evaluateScenarioImpact` and `toPurchaseImpactResult`. It does not write.         |
| Chart before the lab opens  | CashForecast | Presenter mode does not wait on a second forecast. The three-lane chart replaces that cell after the first preview. |
| Lab on Activity and Ask     | Not mounted  | The panel is on Autopilot and Capital Studio, which already hold the money.                                         |
| Save scenario               | Not added    | A draft must not write. Reset requests the seed preview again.                                                      |
| Purchase slider             | Not added    | Feature E owns the purchase review. The evaluator accepts `PurchaseDraft` and does not add a lab control for it.    |
