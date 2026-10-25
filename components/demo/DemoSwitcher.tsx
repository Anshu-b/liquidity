/**
 * @module
 * Segmented links between the three fictional demos.
 * The current screen stays a link, so the header never shows a bare name.
 */
import Link from "next/link";

/** Destinations the demo headers share. `custom` is the editable sandbox. */
export const DEMO_SCREENS = [
  { id: "jeronimo", label: "Jeronimo", href: "/demo" },
  { id: "ishayu", label: "Ishayu", href: "/demo?studio=ishayu" },
  { id: "custom", label: "Your situation", href: "/demo?studio=custom" },
] as const;

/** One entry in `DEMO_SCREENS`. */
export type DemoScreenId = (typeof DEMO_SCREENS)[number]["id"];

/**
 * Switches among Jeronimo, Ishayu, and Your situation.
 *
 * @param props.current - The screen this header is showing. That link is `aria-current="page"`.
 * @returns A navigation group of three links. Ishayu opens Capital Studio. Your situation opens the sandbox route.
 * Side effects: client navigation via Next.js.
 */
export function DemoSwitcher({ current }: { current: DemoScreenId }) {
  return (
    <nav
      aria-label="Demos"
      data-testid="demo-switcher"
      className="flex shrink-0 items-center rounded-full border border-line bg-surface p-0.5 text-xs"
    >
      {DEMO_SCREENS.map((screen) => {
        const selected = screen.id === current;
        return (
          <Link
            key={screen.id}
            href={screen.href}
            aria-current={selected ? "page" : undefined}
            data-testid={`demo-switch-${screen.id}`}
            className={`whitespace-nowrap rounded-full px-2 py-1 ${
              selected ? "bg-ink text-canvas" : "text-muted hover:text-ink"
            }`}
          >
            {screen.label}
          </Link>
        );
      })}
    </nav>
  );
}
