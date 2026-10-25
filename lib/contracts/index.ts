/**
 * @module
 * Shared Liquidity contracts.
 *
 * Import types and helpers from `@/lib/contracts`. Do not declare a second
 * `Money`, `FundingPlan`, or work-item state in a feature folder. Money is
 * integer cents. Rates are decimal annual rates. Scenario dates are
 * `YYYY-MM-DD`. Version: `CONTRACT_SCHEMA_VERSION`.
 *
 * This module imports Zod and nothing else. It must stay free of React,
 * Next.js, Convex, provider SDKs, and the finance engine.
 */
export * from "@/lib/contracts/version";
export * from "@/lib/contracts/money";
export * from "@/lib/contracts/dates";
export * from "@/lib/contracts/enums";
export * from "@/lib/contracts/common";
export * from "@/lib/contracts/accounts";
export * from "@/lib/contracts/transactions";
export * from "@/lib/contracts/obligations";
export * from "@/lib/contracts/funding";
export * from "@/lib/contracts/work";
export * from "@/lib/contracts/audit";
export * from "@/lib/contracts/providers";
export * from "@/lib/contracts/errors";
export * from "@/lib/contracts/assetPolicies";
export * from "@/lib/contracts/explainability";
export * from "@/lib/contracts/activityFeed";
export * from "@/lib/contracts/extension";
export * from "@/lib/contracts/scenarioPreview";
export * from "@/lib/contracts/api";
