/**
 * @module
 * CREAO Recovery Investigator. Live calls use the agent.creao.ai app API.
 */
export { createCreaoAdapter } from "@/lib/providers/creao/adapter";
export { DEFAULT_CREAO_BASE_URL, creaoAppBaseUrl } from "@/lib/providers/creao/config";
export { CREAO_CONTENT_FALLBACK, incidentRequestBody } from "@/lib/providers/creao/recoveryOutput";
