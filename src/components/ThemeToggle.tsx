"use client";

import { useSyncExternalStore } from "react";

type Theme = "ink" | "blush";

function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
const getTheme = (): Theme => (document.documentElement.dataset.theme === "blush" ? "blush" : "ink");
const getServerTheme = (): Theme => "ink";

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme);

  function flip() {
    const next: Theme = theme === "ink" ? "blush" : "ink";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("tagtale-theme", next);
    } catch {
      /* storage can be unavailable; the switch still works for this visit */
    }
  }

  return (
    <div className="pill">
      <span className="serif-i" aria-hidden="true">( Ink )</span>
      <button type="button" className="toggle" role="switch" aria-checked={theme === "blush"} aria-label="Light theme" onClick={flip} />
      <span className="serif-i" aria-hidden="true">( Blush )</span>
    </div>
  );
}
