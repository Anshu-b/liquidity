/**
 * @module
 * Optional Auth0 hooks. Not required for `/demo`.
 *
 * The functions read whether the variables exist. They do not start a login
 * and they do not invent a user. `/demo` stays open either way.
 */

/**
 * True only when every Auth0 variable the login route would need is set.
 *
 * @returns False when any of the four variables is empty. Does not contact Auth0.
 * Side effects: reads `process.env`.
 */
export function isAuth0Configured(): boolean {
  return Boolean(
    process.env.AUTH0_DOMAIN &&
    process.env.AUTH0_CLIENT_ID &&
    process.env.AUTH0_CLIENT_SECRET &&
    process.env.AUTH0_SECRET,
  );
}

/**
 * Starts login. There is no Auth0 route in this build.
 *
 * @returns Never.
 * @throws Always. A configured project still has no callback wired here, and an
 * unconfigured project must not look logged in.
 * Side effects: none.
 */
export function startAuth0Login(): Promise<never> {
  throw new Error("Auth0 login is not wired. /demo does not require it.");
}
