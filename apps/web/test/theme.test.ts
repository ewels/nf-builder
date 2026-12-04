// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  applyThemeChoice,
  createThemeStore,
  parseThemeChoice,
  resolveTheme,
  THEME_STORAGE_KEY,
} from "../src/theme/theme-store";

function memoryStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(THEME_STORAGE_KEY, initial);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

function fakeMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  return {
    set(next: boolean) {
      matches = next;
      for (const l of listeners) l();
    },
    matchMedia: (query: string) =>
      ({
        media: query,
        get matches() {
          return matches;
        },
        addEventListener: (_: string, l: () => void) => listeners.add(l),
        removeEventListener: (_: string, l: () => void) => listeners.delete(l),
      }) as unknown as MediaQueryList,
  };
}

const newRoot = () => document.createElement("html");

describe("F-706 theme state (ADR 0098)", () => {
  it("F-706 UX-01: absent or unknown stored values mean System", () => {
    expect(parseThemeChoice(null)).toBe("system");
    expect(parseThemeChoice("blue")).toBe("system");
    expect(parseThemeChoice("system")).toBe("system");
    expect(parseThemeChoice("dark")).toBe("dark");
    expect(parseThemeChoice("light")).toBe("light");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("F-706 UX-01: a store with nothing stored is System and leaves data-theme off", () => {
    const root = newRoot();
    const media = fakeMedia(true);
    const store = createThemeStore({
      storage: () => memoryStorage(),
      matchMedia: media.matchMedia,
      root,
    });
    expect(store.getState().choice).toBe("system");
    expect(store.getState().resolved).toBe("dark");
    expect(root.hasAttribute("data-theme")).toBe(false);
  });

  it("F-706 UX-01: choosing Dark stores the raw string and sets data-theme; System removes both", () => {
    const root = newRoot();
    const storage = memoryStorage();
    const store = createThemeStore({
      storage: () => storage,
      matchMedia: fakeMedia(false).matchMedia,
      root,
    });
    store.getState().setChoice("dark");
    expect(storage.data.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(store.getState().resolved).toBe("dark");
    store.getState().setChoice("light");
    expect(storage.data.get(THEME_STORAGE_KEY)).toBe("light");
    expect(root.getAttribute("data-theme")).toBe("light");
    store.getState().setChoice("system");
    expect(storage.data.has(THEME_STORAGE_KEY)).toBe(false);
    expect(root.hasAttribute("data-theme")).toBe(false);
    expect(store.getState().resolved).toBe("light");
  });

  it("F-706 UX-01: a stored choice is applied when the store is created", () => {
    const root = newRoot();
    const store = createThemeStore({
      storage: () => memoryStorage("dark"),
      matchMedia: fakeMedia(false).matchMedia,
      root,
    });
    expect(store.getState().choice).toBe("dark");
    expect(root.getAttribute("data-theme")).toBe("dark");
  });

  it("F-706 UX-01: a system change re-resolves under System and is ignored under a fixed choice", () => {
    const media = fakeMedia(false);
    const store = createThemeStore({
      storage: () => memoryStorage(),
      matchMedia: media.matchMedia,
      root: newRoot(),
    });
    media.set(true);
    expect(store.getState().resolved).toBe("dark");
    store.getState().setChoice("light");
    media.set(false);
    media.set(true);
    expect(store.getState().resolved).toBe("light");
  });

  it("F-706 UX-01: storage that throws falls back to System and still switches", () => {
    const root = newRoot();
    const throwing = () => {
      throw new Error("blocked");
    };
    const store = createThemeStore({
      storage: () => ({
        getItem: throwing,
        setItem: throwing,
        removeItem: throwing,
      }),
      matchMedia: fakeMedia(false).matchMedia,
      root,
    });
    expect(store.getState().choice).toBe("system");
    store.getState().setChoice("dark");
    expect(store.getState().choice).toBe("dark");
    expect(root.getAttribute("data-theme")).toBe("dark");
  });

  it("F-706: applyThemeChoice sets or removes data-theme", () => {
    const root = newRoot();
    applyThemeChoice("dark", root);
    expect(root.dataset.theme).toBe("dark");
    applyThemeChoice("system", root);
    expect(root.hasAttribute("data-theme")).toBe(false);
  });
});
