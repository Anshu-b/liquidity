/**
 * @module
 * Link back to the Jeronimo story from Alex or Jordan.
 * It sits outside their studios and does not restyle them.
 */
import Link from "next/link";

/**
 * Returns to the party story.
 *
 * @returns A fixed link. It does not change Alex or Jordan state.
 * Side effects: navigation only.
 */
export function StoryLink() {
  return (
    <Link
      href="/demo"
      data-testid="open-jeronimo"
      className="fixed bottom-4 left-4 z-40 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink shadow-sm"
    >
      Jeronimo
    </Link>
  );
}
