/**
 * @module
 * Jeronimo, Ishayu, and the custom sandbox. Three links, not a fourth page.
 */
import Link from "next/link";

export const DEMO_MODES = [
  { id: "jeronimo", href: "/demo", label: "Jeronimo" },
  { id: "ishayu", href: "/demo?persona=ishayu", label: "Ishayu" },
  { id: "custom", href: "/demo?studio=custom&persona=judge", label: "Your situation" },
] as const;

export type DemoModeId = (typeof DEMO_MODES)[number]["id"];

/**
 * Persona switch for the three demo modes. It stays in the header.
 *
 * @param props.current - The mode this page is showing. Alex leaves every link unselected.
 * @returns A navigation group of three links. It is not a floating layer.
 * Side effects: navigation only.
 */
export function DemoModeSwitch({ current }: { current: DemoModeId | "alex" }) {
  return (
    <nav
      aria-label="Demo persona"
      data-testid="demo-mode-switch"
      className="inline-flex rounded-full border border-line bg-surface p-1"
    >
      {DEMO_MODES.map((mode) => {
        const selected = mode.id === current;
        return (
          <Link
            key={mode.id}
            href={mode.href}
            aria-current={selected ? "page" : undefined}
            data-testid={`mode-${mode.id}`}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              selected ? "bg-ink text-canvas" : "text-ink hover:bg-canvas"
            }`}
          >
            {mode.label}
          </Link>
        );
      })}
    </nav>
  );
}
