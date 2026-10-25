# Feature cut log

Cuts that keep the demo honest. A missing integration is named here instead of being simulated.

## Extension (Phase 4)

- The surface is a toolbar popup. A side panel and an in-page overlay are not built.
- `POST /api/purchase-impact` returns `501 NOT_IMPLEMENTED`. The popup does not show a sample
  forecast. Wiring waits on `evaluateScenarioImpact` and `docs/scenario-evaluator.md`.
- The extractor does not crawl a catalog and does not send page text to a model.
- Stylesheet-only hiding (a class with no inline style) is not detected. The person reviews the
  amount. See decision 99.
- The new Convex pairing functions are in the repo and are not deployed by this change. A live host
  that has not received them fails the pair routes instead of issuing a stand-in code.
- Extension tests are jsdom and the in-memory gateway. They are not a live Chrome or sponsor pass.
