/**
 * @module
 * `POST /api/plan-chat`.
 *
 * Jeronimo and Ishayu are recomputed from fixtures. Custom uses the sandbox
 * planner when this build has one. The model never receives a client balance.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { completePlanChat, type PlanChatTurn } from "@/lib/agents/planChat";
import { isoDateSchema } from "@/lib/contracts";
import { analyzeCapitalStudio } from "@/lib/demo/capitalStudio/analyze";
import { describeCustomPlan } from "@/lib/planChat/customBridge";
import { jeronimoBaselineLine, linesFromJeronimo, linesFromStudio } from "@/lib/planChat/dossier";
import { classifyQuestion, isSensitive, reviewModelText } from "@/lib/planChat/guard";
import {
  PLAN_CHAT_INSTRUCTIONS,
  planChatRedactionLine,
  SCOPE_REFUSAL,
  SENSITIVE_REFUSAL,
  UNAVAILABLE_ANSWER,
} from "@/lib/planChat/messages";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
import { jsonError, newRequestId, RouteFailure } from "@/app/api/_lib/http";

const WINDOW_MS = 10_000;
const MAX_REQUESTS = 30;
const MAX_BODY_CHARS = 48_000;

const stampsByClient = new Map<string, number[]>();

/** A new question, and a user turn in history. Characters, after trim. */
const QUESTION_MAX_CHARS = 500;
/** An assistant turn. Same cap as `responseSchema.answer`. Characters, after trim. */
const ANSWER_MAX_CHARS = 1_200;

const questionSchema = z.string().trim().min(1).max(QUESTION_MAX_CHARS);
const historySchema = z
  .array(
    z.discriminatedUnion("role", [
      z
        .object({
          role: z.literal("user"),
          content: z.string().trim().min(1).max(QUESTION_MAX_CHARS),
        })
        .strict(),
      z
        .object({
          role: z.literal("assistant"),
          content: z.string().trim().min(1).max(ANSWER_MAX_CHARS),
        })
        .strict(),
    ]),
  )
  .max(6);

const symbolSchema = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .regex(/^[A-Za-z0-9./-]+$/)
  .transform((value) => value.toUpperCase());

const bodySchema = z.discriminatedUnion("screen", [
  z
    .object({
      screen: z.literal("jeronimo"),
      question: questionSchema,
      history: historySchema.optional(),
      purchaseAmountCents: z.number().int().positive().max(25_000_000).optional(),
      paycheckDate: isoDateSchema.optional(),
      protectNvda: z.boolean().optional(),
      marketShock: z.number().finite().gte(0).lte(0.9).optional(),
      reserveFloorCents: z.number().int().nonnegative().max(100_000_000).optional(),
      checkout: z.enum(["card", "debit"]).optional(),
      stage: z.enum(["reveal", "stress", "explain"]).optional(),
    })
    .strict(),
  z
    .object({
      screen: z.literal("ishayu"),
      question: questionSchema,
      history: historySchema.optional(),
      protectedSymbols: z.array(symbolSchema).max(4).optional(),
      marketShockPct: z.union([z.literal(0), z.literal(-25)]).optional(),
      excludeBorrowing: z.boolean().optional(),
      selectedSpecId: z
        .string()
        .trim()
        .min(1)
        .max(80)
        .regex(/^[a-z0-9-]+$/)
        .optional(),
    })
    .strict(),
  z
    .object({
      screen: z.literal("custom"),
      question: questionSchema,
      history: historySchema.optional(),
      situation: z.unknown(),
      marketShock: z.union([z.literal(0), z.literal(0.25)]).optional(),
    })
    .strict(),
]);

type ChatBody = z.infer<typeof bodySchema>;

const responseSchema = z
  .object({
    status: z.enum(["answered", "refused_scope", "refused_sensitive", "unavailable"]),
    answer: z.string().min(1).max(ANSWER_MAX_CHARS),
  })
  .strict();

/**
 * Clears the in-memory window. Tests use this so one file does not starve the next.
 *
 * @returns Nothing.
 * Side effects: drops recorded timestamps.
 */
export function resetPlanChatWindow(): void {
  stampsByClient.clear();
}

/**
 * Answers one question about the plan on screen.
 *
 * @param request - JSON body. Jeronimo and Ishayu send knobs, not dollar totals.
 *   The question is at most 500 characters. History is at most six turns. A user
 *   turn is at most 500 characters. An assistant turn is at most 1,200 characters,
 *   the same cap as an answer. A longer turn is a bad body.
 * @param now - Clock for the rate limit. Defaults to `Date.now()`.
 * @returns 200 with an answer or a refusal, 400 for a bad body, 403 for another
 *   origin, or 429 when the window is full. Sensitive and off-topic user turns are
 *   refused before the model runs. The response has no
 *   `Access-Control-Allow-Origin` header.
 * Side effects: updates the rate window. May call Claude. Does not log the question.
 */
export async function handlePlanChat(request: Request, now = Date.now()): Promise<Response> {
  const requestId = newRequestId();
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_CHARS) {
      throw new RouteFailure("INVALID_INPUT", "That request is too large.");
    }
    if (!takeSlot(clientKey(request), now)) {
      throw new RouteFailure("RATE_LIMITED", "Too many questions. Wait a moment and try again.");
    }
    if (!sameOrigin(request)) {
      throw new RouteFailure("FORBIDDEN", "This assistant only answers requests from this site.");
    }
    let payload: unknown;
    try {
      payload = text.trim() === "" ? {} : (JSON.parse(text) as unknown);
    } catch {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const parsed = bodySchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const history = parsed.data.history ?? [];
    if (isSensitive(parsed.data.question) || history.some((turn) => isSensitive(turn.content))) {
      return chatJson({ status: "refused_sensitive", answer: SENSITIVE_REFUSAL });
    }
    if (classifyQuestion(parsed.data.question) !== "allow") {
      return chatJson({ status: "refused_scope", answer: SCOPE_REFUSAL });
    }
    const lines = capLines(buildLines(parsed.data));
    if (lines.length === 0) {
      throw new RouteFailure("INVALID_INPUT", "This plan did not publish anything to explain.");
    }
    if (lines.some((line) => isSensitive(line))) {
      return chatJson({ status: "refused_sensitive", answer: SENSITIVE_REFUSAL });
    }
    const planText = lines.join("\n");
    const completed = await completePlanChat({
      system: `${PLAN_CHAT_INSTRUCTIONS}\n\n${planChatRedactionLine()}\n\nPLAN:\n${planText}`,
      messages: modelMessages(history, parsed.data.question),
    });
    if (!completed.ok) return chatJson({ status: "unavailable", answer: UNAVAILABLE_ANSWER });
    const review = reviewModelText(completed.text, planText);
    if (review.action === "sensitive") {
      return chatJson({ status: "refused_sensitive", answer: review.text });
    }
    return chatJson({ status: "answered", answer: review.text });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

function buildLines(body: ChatBody): string[] {
  if (body.screen === "jeronimo") {
    const knobs = {
      ...(body.purchaseAmountCents === undefined
        ? {}
        : { purchaseAmountCents: body.purchaseAmountCents }),
      ...(body.paycheckDate === undefined ? {} : { paycheckDate: body.paycheckDate }),
      ...(body.protectNvda === undefined ? {} : { protectNvda: body.protectNvda }),
      ...(body.marketShock === undefined ? {} : { marketShock: body.marketShock }),
      ...(body.reserveFloorCents === undefined
        ? {}
        : { reserveFloorCents: body.reserveFloorCents }),
      ...(body.checkout === undefined ? {} : { checkout: body.checkout }),
    };
    const current = runJeronimoShellAnalysis(knobs, "plan-chat");
    const stage = body.stage ?? "explain";
    const shocked = (body.marketShock ?? 0) > 0;
    const baseline =
      shocked && (stage === "explain" || stage === "stress")
        ? runJeronimoShellAnalysis({ ...knobs, marketShock: 0 }, "plan-chat-base").analysis
        : undefined;
    const lines = linesFromJeronimo(current.analysis, body.marketShock ?? 0, stage, {
      ...(baseline === undefined ? {} : { baseline }),
      ...(body.paycheckDate === undefined ? {} : { paycheckDate: body.paycheckDate }),
    });
    if (stage === "explain" && baseline) lines.push(jeronimoBaselineLine(baseline));
    return lines;
  }
  if (body.screen === "ishayu") {
    const result = analyzeCapitalStudio({
      ...(body.protectedSymbols === undefined ? {} : { protectedSymbols: body.protectedSymbols }),
      ...(body.marketShockPct === undefined ? {} : { marketShockPct: body.marketShockPct }),
      ...(body.excludeBorrowing === undefined ? {} : { excludeBorrowing: body.excludeBorrowing }),
    });
    if (!result.ok) throw new RouteFailure("INVALID_INPUT", result.error);
    return linesFromStudio(result.studio, body.selectedSpecId);
  }
  const described = describeCustomPlan({
    situation: body.situation,
    ...(body.marketShock === undefined ? {} : { marketShock: body.marketShock }),
  });
  if (!described.ok) throw new RouteFailure("INVALID_INPUT", described.error);
  return described.lines;
}

function modelMessages(
  history: readonly { role: "user" | "assistant"; content: string }[],
  question: string,
): PlanChatTurn[] {
  const kept: PlanChatTurn[] = [];
  for (const turn of history) {
    if (classifyQuestion(turn.content) !== "allow") continue;
    const last = kept[kept.length - 1];
    if (last && last.role === turn.role) {
      last.content = `${last.content}\n${turn.content}`;
      continue;
    }
    kept.push({ role: turn.role, content: turn.content });
  }
  while (kept[0]?.role === "assistant") kept.shift();
  const last = kept[kept.length - 1];
  if (last?.role === "user") last.content = `${last.content}\n${question}`;
  else kept.push({ role: "user", content: question });
  const messages = kept.slice(-6);
  while (messages[0]?.role === "assistant") messages.shift();
  return messages.length > 0 ? messages : [{ role: "user", content: question }];
}

function capLines(lines: readonly string[]): string[] {
  return lines
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 80)
    .map((line) => line.slice(0, 500));
}

function takeSlot(key: string, now: number): boolean {
  const recent = (stampsByClient.get(key) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) {
    stampsByClient.set(key, recent);
    return false;
  }
  recent.push(now);
  stampsByClient.set(key, recent);
  return true;
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const raw = forwarded?.split(",")[0]?.trim() || "local";
  return raw.slice(0, 80);
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null || origin.trim() === "") return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  // `next dev` records the request URL as localhost even when the browser
  // loaded 127.0.0.1. The Host header is the name the browser actually used.
  const hostHeader = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const forwardedHost = hostHeader?.split(",")[0]?.trim();
  if (forwardedHost && forwardedHost === originHost) return true;
  try {
    return originHost === new URL(request.url).host;
  } catch {
    return false;
  }
}

function chatJson(body: z.infer<typeof responseSchema>): Response {
  const response = NextResponse.json(responseSchema.parse(body));
  response.headers.set("cache-control", "no-store");
  return response;
}
