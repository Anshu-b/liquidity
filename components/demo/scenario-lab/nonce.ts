/**
 * @module
 * Drops a scenario-preview response that is no longer the latest request.
 */

/**
 * Keeps a preview only when its nonce and snapshot version are current.
 *
 * @param latestNonce - Nonce of the request the screen is still waiting on.
 * @param responseNonce - Nonce echoed by the server. Not a secret.
 * @param responseVersion - Snapshot counter on the response.
 * @param shownVersion - Snapshot counter the screen is showing.
 * @returns True when the response may replace the visible preview.
 * Side effects: none.
 */
export function shouldApplyPreviewResponse(
  latestNonce: string,
  responseNonce: string,
  responseVersion: number,
  shownVersion: number,
): boolean {
  return responseNonce === latestNonce && responseVersion === shownVersion;
}
