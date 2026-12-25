import { useSyncExternalStore } from "react";
import { setPref } from "./prefs";

export type Theme = "system" | "light" | "dark";
const STORAGE_KEY = "mm-theme";
const listeners = new Set<() => void>();
let mediaBound = false;

function prefersDark(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);
}

function syncHtmlClass(theme: Theme): void {
  if (typeof document === "undefined") return;
  const isDark = theme === "dark" || (theme === "system" && prefersDark());
  document.documentElement.classList.toggle("dark", isDark);
}

function bindSystemListener(): void {
  if (mediaBound || typeof window === "undefined" || !window.matchMedia) return;
  mediaBound = true;
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (getTheme() === "system") {
      syncHtmlClass("system");
      listeners.forEach((l) => l());
    }
  };
  mq.addEventListener?.("change", onChange);
}

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(STORAGE_KEY);
    if (t === "light" || t === "dark" || t === "system") return t;
    return "light";
  } catch {
    return "light";
  }
}

/** Change the look of the page only (used when restoring a saved choice). */
export function applyTheme(theme: Theme): void {
  bindSystemListener();
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* storage unavailable */
  }
  syncHtmlClass(theme);
  listeners.forEach((l) => l());
}

/** The user's choice: apply it now and remember it in their account. */
export function chooseTheme(theme: Theme): void {
  applyTheme(theme);
  setPref("theme", theme);
}

export function effectiveTheme(theme: Theme): "light" | "dark" {
  if (theme === "system") return prefersDark() ? "dark" : "light";
  return theme;
}

export function useTheme(): Theme {
  return useSyncExternalStore((cb) => {
    bindSystemListener();
    listeners.add(cb);
    return () => { listeners.delete(cb); };
  }, getTheme);
}
