/**
 * Resets a running local demo to the seeded start.
 *
 * Talks to `POST /api/demo/reset` on the dev server. It does not deploy, and it
 * does not print secrets. `pnpm reset-demo` stays the unimplemented stub.
 */
const base = (process.env.DEMO_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");

async function main(): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${base}/api/demo/reset`, { method: "POST" });
  } catch {
    console.error(`demo:reset could not reach ${base}. Start \`pnpm dev\` first.`);
    process.exitCode = 1;
    return;
  }
  const text = await response.text();
  let body: { applied?: boolean; mode?: string; detail?: string } = {};
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    body = {};
  }
  if (!response.ok || body.applied !== true) {
    console.error(body.detail ?? `demo:reset failed with HTTP ${response.status}.`);
    process.exitCode = 1;
    return;
  }
  console.log(body.detail ?? "Demo reset.");
  console.log("Reload http://127.0.0.1:3000/demo?presenter=1");
}

void main();
