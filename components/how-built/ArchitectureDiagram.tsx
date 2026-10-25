/**
 * @module
 * Runtime diagram. Each box says whether that piece is real in this build.
 */
import type { IllustrativeTaxFacts } from "@/app/illustrativeTaxCopy";

/**
 * Architecture boxes.
 *
 * @param props - Illustrative tax rates read from the engine defaults.
 * @returns A labeled diagram. It does not fetch.
 * Side effects: none.
 */
export function ArchitectureDiagram({ tax }: { tax: IllustrativeTaxFacts }) {
  const boxes = [
    {
      title: "Three pages",
      body: "Landing, demo, and this essay. Real.",
      tag: "Real UI",
    },
    {
      title: "Demo session",
      body: "The demo opens a session and runs the finance engine on the Alex and Ishayu seeds. If that session fails, the screen falls back to the oracle and says so.",
      tag: "Session or fixture",
    },
    {
      title: "Finance engine",
      body: `Pure TypeScript prices plans in integer cents. Simulated sales include illustrative federal capital-gains tax: short-term ${tax.shortTermPercent}%, long-term ${tax.longTermPercent}%, long-term after more than ${tax.holdingDays} days.`,
      tag: "Running",
    },
    {
      title: "Route handlers",
      body: "Same-origin /api routes run the engine, then call the gateway. The browser does not import the engine.",
      tag: "Real",
    },
    {
      title: "Convex",
      body: "The schema is in the repo. A deployment stores the session when one is configured. Otherwise the in-memory gateway holds it.",
      tag: "Memory or deployment",
    },
    {
      title: "Claude, CREAO, Nessie",
      body: "Each adapter runs when its credential is verified. A missing credential stays not configured. Execution stays withheld until a live Nessie acknowledgement.",
      tag: "Live when verified",
    },
  ];
  return (
    <figure aria-labelledby="architecture-heading">
      <figcaption id="architecture-heading" className="text-lg font-semibold text-ink">
        What runs today
      </figcaption>
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {boxes.map((box) => (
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
        The path is browser, then a same-origin route, then the pure engine, then the gateway. A
        provider is called only after that, and only when it is configured.
      </p>
    </figure>
  );
}
