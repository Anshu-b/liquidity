# Feature cuts

Cuts for the experience extension. Later phases append their own rows.

| Item                        | Decision          | Why                                                                                                                                                                                  |
| --------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Phases 3–6                  | Not in X1a or X1b | Explainability, activity replay, the Chrome extension, and `POST /api/purchase-impact` belong to the other agents. The purchase change type is on the evaluator so they can call it. |
| `reasonCode` on candidates  | Not added         | Feature C owns that field.                                                                                                                                                           |
| Horizon values `7` and `30` | Slice only        | `HorizonDays` stays `60 \| 180`. A new enum member would be a stored-contract change.                                                                                                |
| Card cycle of 30 days       | Estimated         | Alex has no statement close date. The next due date is labeled estimated. A missing due date stays unknown.                                                                          |
| Presenter steps             | Unchanged         | The lab is collapsed. The nine-step path is not extended.                                                                                                                            |
| Purchase-impact route       | Not mounted       | X1 exposes the function and `snapshotFromWorkspace`. The extension agent mounts the route.                                                                                           |
