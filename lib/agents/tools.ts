/**
 * @module
 * Claude tool names. The list itself is a contract exported from `@/lib/contracts`.
 * This module re-exports it so Agent D has the path the plan names. Do not add
 * an execution tool here.
 */
export {
  CLAUDE_MAX_TOOL_CALLS,
  CLAUDE_READ_ONLY_TOOLS,
  CLAUDE_USER_VISIBLE_TIMEOUT_MS,
} from "@/lib/contracts";
