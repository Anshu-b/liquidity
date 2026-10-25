/**
 * @module
 * Barrel for every Zod schema in the shared contract.
 *
 * The plan names this file as the validator entry point. Domain files next to
 * it own the definitions; this module re-exports them so route handlers can
 * import validators from one path. Types are re-exported from `index.ts`.
 */
export { centsSchema, annualRateSchema, moneySchema } from "@/lib/contracts/money";
export { isoDateSchema, isoDateTimeSchema } from "@/lib/contracts/dates";
export {
  dataOriginSchema,
  verificationSchema,
  assetKindSchema,
  accountKindSchema,
  holdingKindSchema,
  fundingKindSchema,
  obligationKindSchema,
  actorSchema,
  workStateSchema,
  workCommandSchema,
  creditFacilitySchema,
  valuationMethodSchema,
  planStatusSchema,
  obligationStatusSchema,
  transactionKindSchema,
  baselineIdSchema,
  providerNameSchema,
  responseProvenanceSchema,
  providerConnectionStatusSchema,
  providerRunStatusSchema,
  scenarioEventSchema,
  demoPersonaIdSchema,
  horizonDaysSchema,
  publicActionNameSchema,
} from "@/lib/contracts/enums";
export {
  idSchema,
  decimalQuantitySchema,
  unitRatioSchema,
  provenanceSchema,
} from "@/lib/contracts/common";
export {
  taxLotSchema,
  creditTermsSchema,
  financialAccountSchema,
  holdingSchema,
  propertySchema,
} from "@/lib/contracts/accounts";
export { ledgerLegSchema, transactionSchema } from "@/lib/contracts/transactions";
export { obligationSchema, inflowSchema, policySchema } from "@/lib/contracts/obligations";
export {
  fundingActionSchema,
  fundingPlanSchema,
  excludedInstrumentSchema,
  dailyForecastSchema,
  fundingDecisionSchema,
  hypotheticalFacilitySchema,
} from "@/lib/contracts/funding";
export { workItemSchema } from "@/lib/contracts/work";
export { auditEventSchema, providerRunSchema } from "@/lib/contracts/audit";
export {
  providerHealthSchema,
  claudeExplainRequestSchema,
  claudeExplainResultSchema,
  creaoIncidentPacketSchema,
  creaoRunHandleSchema,
  nessieAccountSnapshotSchema,
  nessieTransferRequestSchema,
  nessieTransferResultSchema,
  crsCreditSnapshotSchema,
  marketPriceSchema,
  fhfaIndexPointSchema,
} from "@/lib/contracts/providers";
export { apiErrorCodeSchema, apiErrorBodySchema } from "@/lib/contracts/errors";
export {
  purchaseAmountKindSchema,
  extractionMethodSchema,
  extractionConfidenceSchema,
  purchaseLineSchema,
  purchaseDraftSchema,
  purchasePaymentMethodSchema,
  purchaseImpactRequestSchema,
  purchaseAffordabilitySchema,
  purchaseAssumptionSchema,
  purchaseCandidateSummarySchema,
  purchaseImpactResultSchema,
  extensionScopeSchema,
  extensionPairStartResponseSchema,
  extensionPairCompleteRequestSchema,
  extensionPairCompleteResponseSchema,
  extensionDisconnectResponseSchema,
} from "@/lib/contracts/extension";
export {
  assetRuleSchema,
  policyScopeSchema,
  assetInstrumentKindSchema,
  collateralDispositionSchema,
  instrumentKeySchema,
  assetPolicyProposalSchema,
  assetPolicySchema,
  assetPolicyDraftSchema,
  effectiveAssetRestrictionsSchema,
  holdingSaleRestrictionSchema,
  createAssetPolicyDraftRequestSchema,
  assetPolicyDraftResponseSchema,
  confirmAssetPolicyRequestSchema,
  assetPolicyMutationResponseSchema,
  listAssetPoliciesResponseSchema,
  patchAssetPolicyRequestSchema,
  deleteAssetPolicyRequestSchema,
} from "@/lib/contracts/assetPolicies";
export {
  previewHorizonDaysSchema,
  proposedChangeSchema,
  scenarioAssumptionSchema,
  scenarioMarkerSchema,
  purchaseEffectSchema,
  scenarioReservesSchema,
  scenarioComparisonSchema,
  scenarioImpactSchema,
  scenarioClampSchema,
  scenarioPreviewRequestSchema,
  scenarioPreviewResponseSchema,
} from "@/lib/contracts/scenarioPreview";
export {
  personaSummarySchema,
  createSessionRequestSchema,
  createSessionResponseSchema,
  readSessionResponseSchema,
  workspaceSnapshotSchema,
  injectScenarioRequestSchema,
  injectScenarioResponseSchema,
  planOverrideSchema,
  createPlanRequestSchema,
  createPlanResponseSchema,
  workActionRequestSchema,
  workActionResponseSchema,
  assistantRequestSchema,
  assistantResponseSchema,
  startRecoveryRequestSchema,
  startRecoveryResponseSchema,
  recoveryStatusQuerySchema,
  recoveryStatusResponseSchema,
  storedRecoveryResultSchema,
  providerStatusRowSchema,
  providerStatusResponseSchema,
} from "@/lib/contracts/api";
export {
  STRATEGY_REASON_CODES,
  strategyReasonCodeSchema,
  strategyCompositionLegSchema,
  strategyCandidateEvaluationSchema,
  strategyComparisonSchema,
  NO_FEASIBLE_STRATEGY,
} from "@/lib/contracts/explainability";
export {
  ACTIVITY_TONES,
  activityToneSchema,
  activityEventSchema,
  activityFeedResponseSchema,
  activitySourcesSchema,
} from "@/lib/contracts/activityFeed";
