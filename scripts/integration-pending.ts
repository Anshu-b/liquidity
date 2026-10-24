/**
 * Integration tests are not part of the scaffold.
 * Exit 2 so a green unit run is not mistaken for a provider integration.
 */
console.error(
  "No integration tests in the scaffold. Agent E owns tests/integration. This is not a provider pass.",
);
process.exitCode = 2;
