/**
 * @module
 * Runtime diagram. Each box says whether that piece is real in this build.
 */
const BOXES = [
  {
    title: "Three pages",
    body: "Landing, demo, and this essay. Real.",
    tag: "Real UI",
  },
  {
    title: "Fixture screen model",
    body: "The demo reads Alex and Jordan seeds. A reducer stands in for Convex.",
    tag: "Fictional scenario",
  },
  {
    title: "Finance engine",
    body: "Pure TypeScript. Stubs still throw. The UI does not call them.",
    tag: "Not running",
  },
  {
    title: "Route handlers",
    body: "No /api routes yet. The browser does not talk to Convex.",
    tag: "Not built",
  },
  {
    title: "Convex",
    body: "Schema is in the repo. No deployment, no session rows.",
    tag: "Not configured",
  },
  {
    title: "Claude, CREAO, Nessie",
    body: "Adapters exist as interfaces. None of them have been called.",
    tag: "Not configured",
  },
] as const;

/**
 * Architecture boxes.
 *
 * @returns A labeled diagram. It does not fetch.
 * Side effects: none.
 */
export function ArchitectureDiagram() {
  return (
    <figure aria-labelledby="architecture-heading">
      <figcaption id="architecture-heading" className="text-lg font-semibold text-ink">
        What runs today
      </figcaption>
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {BOXES.map((box) => (
          <div key={box.title} className="rounded-2xl border border-line bg-surface p-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-forest">
              {box.tag}
            </p>
            <h3 className="mt-2 text-base font-semibold text-ink">{box.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{box.body}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">
        The intended path is browser → same-origin route → pure engine → Convex mutation, and only
        then a provider. That path is not wired. The demo never pretends it is.
      </p>
    </figure>
  );
}
