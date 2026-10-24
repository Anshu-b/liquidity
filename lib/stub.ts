/**
 * @module
 * Shared failure for scaffold stubs.
 *
 * Feature modules export real TypeScript signatures so later agents have a
 * stable place to implement. Until then, calling a stub throws. A stub must
 * never return a fabricated balance, plan, or provider success.
 */

/**
 * Stops execution with a stable error that names the file still owned by a
 * later agent.
 *
 * @param moduleId - Repo-relative module path, such as `lib/finance/project.ts`.
 * @returns Never returns.
 * @throws Always. The message points at `docs/PARALLEL_WORK.md`.
 * Side effects: none.
 */
export function notImplemented(moduleId: string): never {
  throw new Error(
    `${moduleId} is a scaffold stub with no behavior. The owner and the files they may edit are in docs/PARALLEL_WORK.md.`,
  );
}
