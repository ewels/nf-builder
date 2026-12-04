// Light, dark or system theme (F-706, ADR 0098): a reader's preference kept in localStorage, not in a project.
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { safeStorage } from "../layout/safe-storage";

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

/** Raw "light" or "dark"; absent means System. Not zustand's persist JSON, so the bootstrap can read it plainly. */
export const THEME_STORAGE_KEY = "nf-builder:theme";
export const THEME_CHOICES: readonly ThemeChoice[] = [
  "light",
  "dark",
  "system",
];
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function parseThemeChoice(stored: string | null): ThemeChoice {
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function resolveTheme(
  choice: ThemeChoice,
  systemDark: boolean,
): ResolvedTheme {
  return choice === "system" ? (systemDark ? "dark" : "light") : choice;
}

/** Light and dark set `data-theme` on the root; System removes it so the media query decides. */
export function applyThemeChoice(choice: ThemeChoice, root: HTMLElement): void {
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
}

export interface ThemeState {
  readonly choice: ThemeChoice;
  readonly resolved: ResolvedTheme;
  setChoice(choice: ThemeChoice): void;
}

export interface ThemeEnv {
  storage?: () => Pick<Storage, "getItem" | "setItem" | "removeItem">;
  matchMedia?: (query: string) => MediaQueryList;
  root?: HTMLElement;
}

// Without a window or matchMedia (server-side rendering, jsdom in unit tests) the system is light and there is no root to mark.
const noMedia = {
  matches: false,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
} as unknown as MediaQueryList;

function defaultMatchMedia(query: string): MediaQueryList {
  return typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
    ? noMedia
    : window.matchMedia(query);
}

function defaultRoot(): HTMLElement | undefined {
  return typeof document === "undefined" ? undefined : document.documentElement;
}

export function createThemeStore(env: ThemeEnv = {}): StoreApi<ThemeState> {
  const storage = safeStorage(env.storage ?? (() => window.localStorage));
  const media = (env.matchMedia ?? defaultMatchMedia)(DARK_QUERY);
  const root = env.root ?? defaultRoot();
  const initial = parseThemeChoice(
    storage.getItem(THEME_STORAGE_KEY) as string | null,
  );
  if (root) applyThemeChoice(initial, root);
  const store = createStore<ThemeState>()((set) => ({
    choice: initial,
    resolved: resolveTheme(initial, media.matches),
    setChoice: (choice) => {
      if (choice === "system") storage.removeItem(THEME_STORAGE_KEY);
      else storage.setItem(THEME_STORAGE_KEY, choice);
      if (root) applyThemeChoice(choice, root);
      set({ choice, resolved: resolveTheme(choice, media.matches) });
    },
  }));
  media.addEventListener("change", () => {
    const { choice } = store.getState();
    store.setState({ resolved: resolveTheme(choice, media.matches) });
  });
  return store;
}

let instance: StoreApi<ThemeState> | undefined;

function current(): StoreApi<ThemeState> {
  if (instance === undefined) instance = createThemeStore();
  return instance;
}

/** The app's store, made on first use. */
export const themeStore: StoreApi<ThemeState> = {
  getState: () => current().getState(),
  getInitialState: () => current().getInitialState(),
  setState: ((...args: unknown[]) =>
    (current().setState as (...a: unknown[]) => void)(
      ...args,
    )) as StoreApi<ThemeState>["setState"],
  subscribe: (listener) => current().subscribe(listener),
};

/** Reads the stored choice and sets `data-theme`; called first in the entry module, before React renders. */
export function startTheme(): void {
  current();
}

export function useTheme<T>(selector: (state: ThemeState) => T): T {
  return useStore(themeStore, selector);
}
