/**
 * @module
 * Client root for the Jeronimo story on `/demo`.
 * Presentation mode walks the stages. It does not hard-code an engine result.
 */
"use client";

import { useEffect } from "react";
import { JeronimoShell } from "@/components/jeronimo/shell/JeronimoShell";
import { useJeronimoDemo } from "@/components/jeronimo/state/useJeronimoDemo";

/**
 * Jeronimo golden demo.
 *
 * @param props.initialPresentation - True when the page was opened with `?present=1`.
 * @returns The fixed shell on the problem stage.
 * Side effects: analysis requests from the shell, and arrow keys while presentation is on.
 */
export function JeronimoDemo({ initialPresentation }: { initialPresentation: boolean }) {
  const demo = useJeronimoDemo(initialPresentation);
  const { presentation, advance, retreat } = demo;

  useEffect(() => {
    if (!presentation) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        advance();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        retreat();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presentation, advance, retreat]);

  return <JeronimoShell demo={demo} />;
}
