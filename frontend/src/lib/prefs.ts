/**
 * Preferences that survive page changes, reloads and devices.
 * Each change is written to local storage at once (so it is never lost on navigation) and sent to the
 * database a moment later. On sign-in the newer of the two copies wins, per key.
 */
import { useCallback, useRef, useSyncExternalStore } from "react";
import { api, type PrefEntry } from "./api";

let uid: number | null = null;
let cache: Record<string, PrefEntry> = {};
const listeners = new Set<() => void>();
const timers: Record<string, ReturnType<typeof setTimeout>> = {};

const lsKey = (key: string) => `mm:${uid}:${key}`;
const notify = () => listeners.forEach((l) => l());
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

function readLocal(key: string): PrefEntry | undefined {
  try {
    const raw = localStorage.getItem(lsKey(key));
    return raw ? (JSON.parse(raw) as PrefEntry) : undefined;
  } catch { return undefined; }
}
function writeLocal(key: string, entry: PrefEntry): void {
  try { localStorage.setItem(lsKey(key), JSON.stringify(entry)); } catch { /* storage full or blocked */ }
}
function localKeys(userId: number): string[] {
  const prefix = `mm:${userId}:`;
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) out.push(k.slice(prefix.length));
    }
  } catch { /* ignore */ }
  return out;
}

export function initPrefs(userId: number, server: Record<string, PrefEntry>): void {
  uid = userId;
  cache = {};
  const keys = new Set([...Object.keys(server), ...localKeys(userId)]);
  for (const key of keys) {
    const local = readLocal(key);
    const remote = server[key];
    const localWins = !!local && (!remote || local.at > remote.at);
    const winner = localWins ? local : remote;
    if (!winner) continue;
    cache[key] = winner;
    if (localWins) schedule(key);   // this device has something newer than the database
    else writeLocal(key, winner);
  }
  notify();
}

export function resetPrefs(clearLocal: boolean): void {
  if (clearLocal && uid != null) for (const k of localKeys(uid)) { try { localStorage.removeItem(lsKey(k)); } catch { /* ignore */ } }
  for (const k of Object.keys(timers)) { clearTimeout(timers[k]); delete timers[k]; }
  uid = null;
  cache = {};
  notify();
}

function schedule(key: string): void {
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => { delete timers[key]; void push(key, false); }, 700);
}
async function push(key: string, keepalive: boolean): Promise<void> {
  const e = cache[key];
  if (!e || uid == null) return;
  try { await api.putPref(key, e.value, e.at, keepalive); } catch { /* local copy stays; retried on next change */ }
}

/** Send anything still waiting. Used before logout and when the tab is hidden or closed. */
export async function flushPrefs(keepalive = false): Promise<void> {
  const keys = Object.keys(timers);
  for (const k of keys) { clearTimeout(timers[k]); delete timers[k]; }
  await Promise.all(keys.map((k) => push(k, keepalive)));
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { void flushPrefs(true); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flushPrefs(true); });
}

export function getPref<T>(key: string, fallback: T): T {
  const e = cache[key];
  return e ? (e.value as T) : fallback;
}

export function setPref<T>(key: string, value: T): void {
  if (uid == null) return;
  const entry: PrefEntry = { value, at: Date.now() };
  cache = { ...cache, [key]: entry };
  writeLocal(key, entry);
  schedule(key);
  notify();
}

export function usePref<T>(key: string, fallback: T): [T, (v: T | ((prev: T) => T)) => void] {
  const fb = useRef(fallback);
  const entry = useSyncExternalStore(subscribe, () => cache[key]);
  const value = entry ? (entry.value as T) : fb.current;
  const set = useCallback((v: T | ((prev: T) => T)) => {
    const prev = getPref<T>(key, fb.current);
    setPref(key, typeof v === "function" ? (v as (p: T) => T)(prev) : v);
  }, [key]);
  return [value, set];
}
