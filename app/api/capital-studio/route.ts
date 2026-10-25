/**
 * @module
 * `POST /api/capital-studio`.
 *
 * Recomputes Jordan's funding picture. It does not store a plan, open a
 * session, or call a provider.
 */
import { NextResponse } from "next/server";
import { analyzeCapitalStudio } from "@/lib/demo/capitalStudio/analyze";
import { capitalStudioRequestSchema } from "@/lib/demo/capitalStudio/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Prices the committed Jordan seed for the studio screen. */
export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "The request body must be JSON." }, { status: 400 });
  }
  const parsed = capitalStudioRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "The request does not match the studio options." },
      { status: 400 },
    );
  }
  const result = analyzeCapitalStudio(parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, requestId: parsed.data.requestId ?? null },
      { status: 400 },
    );
  }
  return NextResponse.json(result.studio);
}
