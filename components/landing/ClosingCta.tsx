/**
 * @module
 * Closing call to action. Full-bleed mint band.
 */
import { ButtonLink } from "@/components/ui";

/**
 * Last prompt before the footer.
 *
 * @returns A mint band linking to the demo.
 * Side effects: none.
 */
export function ClosingCta() {
  return (
    <section className="mt-12 bg-mint">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col items-start gap-6 px-4 py-16 sm:px-6 lg:py-20">
        <h2 className="max-w-xl font-serif text-4xl leading-tight tracking-tight text-ink sm:text-5xl">
          See the replan happen in under two minutes.
        </h2>
        <ButtonLink href="/demo">Try interactive demo</ButtonLink>
      </div>
    </section>
  );
}
