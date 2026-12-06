import "@testing-library/jest-dom/vitest";

import { setStrictTemplates } from "@/i18n/answers";
import { loadKnowledge } from "@/lib/engine";

// In tests an unknown answer-template key is a bug: throw instead of rendering the fallback sentence.
setStrictTemplates(true);

// The facade loads the knowledge base lazily (dynamic import). Tests call the facade synchronously,
// so it is loaded once here, before any test runs.
await loadKnowledge();

// Node 25 has its own global `localStorage` and `sessionStorage`, without methods unless a storage
// file is configured, and they hide the jsdom ones. Point the globals back at jsdom's real Storage
// (vitest exposes the jsdom instance as the global `jsdom`).
const jsdomWindow = (globalThis as { jsdom?: { window: Window } }).jsdom?.window;
for (const name of ["localStorage", "sessionStorage"] as const) {
  if (jsdomWindow && typeof globalThis[name]?.clear !== "function") {
    Object.defineProperty(globalThis, name, { configurable: true, value: jsdomWindow[name] });
  }
}

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
