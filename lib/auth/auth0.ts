/**
 * @module
 * Optional Auth0 hooks. Not configured and not required for `/demo`.
 * Agent E implements these only if the owner provisions Auth0. Until then the
 * functions throw, which is preferable to a fake login.
 */
import { notImplemented } from "@/lib/stub";

/** True only when the Auth0 environment variables are all present. The stub does not read them. */
export function isAuth0Configured(): boolean {
  return notImplemented("lib/auth/auth0.ts");
}

/**
 * Starts login. Must not be linked from the anonymous demo path.
 *
 * @throws Always, until Agent E replaces this stub.
 */
export function startAuth0Login(): Promise<never> {
  return notImplemented("lib/auth/auth0.ts");
}
