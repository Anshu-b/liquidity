/**
 * @module
 * Claude and CREAO entry points.
 */
export { createClaudeAdapter } from "@/lib/agents/explainer/adapter";
export { DEFAULT_CLAUDE_MODEL_ID } from "@/lib/agents/explainer/config";
export { uncitedDollarTokens } from "@/lib/agents/explainer/dollars";
export { templateExplanation } from "@/lib/agents/explainer/template";
export { createCreaoAdapter } from "@/lib/providers/creao/adapter";
export { buildIncidentPacket } from "@/lib/agents/recovery";
export type { IncidentPacketInput } from "@/lib/agents/recovery";
export {
  CLAUDE_MAX_TOOL_CALLS,
  CLAUDE_READ_ONLY_TOOLS,
  CLAUDE_USER_VISIBLE_TIMEOUT_MS,
} from "@/lib/agents/tools";
