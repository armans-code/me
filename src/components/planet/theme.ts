import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

/** The root layout's inline script sets the class before first paint. */
function current(): Theme {
  return document.documentElement.classList.contains("light") ? "light" : "dark";
}

function subscribe(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, current, () => "dark");
}

export function toggleTheme() {
  const next: Theme = current() === "dark" ? "light" : "dark";
  document.documentElement.classList.toggle("dark", next === "dark");
  document.documentElement.classList.toggle("light", next === "light");
  try {
    localStorage.setItem("theme", next);
  } catch {
    // The choice just won't be remembered.
  }
}
