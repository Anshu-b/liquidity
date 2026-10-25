/**
 * @module
 * Stale-response check for Capital Studio fetches.
 *
 * The browser drops a body whose id is not the latest request it sent.
 */

/**
 * @param expectedId - Id of the response being handled.
 * @param latestId - Id of the newest request still in flight or last sent.
 * @param receivedId - Id echoed by the route.
 * @returns True when this body belongs to the current request.
 * Side effects: none.
 */
export function acceptStudioResponse(
  expectedId: string,
  latestId: string,
  receivedId: string,
): boolean {
  return expectedId.length > 0 && expectedId === latestId && expectedId === receivedId;
}
