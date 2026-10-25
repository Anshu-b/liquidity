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
 * Persona switch for the three demo modes.
 *
 * @param props.current - The mode this page is showing. Alex leaves every link unselected.
 * @param props.placement - `inline` sits in a header. `floating` stays on top of the other demos.
 * @returns A navigation group of three links.
 * Side effects: navigation only.
 */
export function DemoModeSwitch({
  current,
  placement = "inline",
}: {
  current: DemoModeId | "alex";
  placement?: "inline" | "floating";
}) {
  const nav = (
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
  if (placement === "floating") {
    const style =
      current === "jeronimo"
        ? { top: "0.5rem", left: "34rem" }
        : { top: "3.75rem", right: "1rem" };
    return (
      <div className="fixed z-[80]" style={style}>
        {nav}
      </div>
    );
  }
  return nav;
}
