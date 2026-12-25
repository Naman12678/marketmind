import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api, type User } from "./lib/api";
import { flushPrefs, getPref, initPrefs, resetPrefs } from "./lib/prefs";
import { applyTheme, type Theme } from "./lib/theme";

interface AuthCtx {
  user: User | null;
  loading: boolean;
  setUser: (u: User | null) => void;
  /** Call right after a successful sign-in or sign-up so saved preferences are restored first. */
  onAuthed: (u: User) => Promise<void>;
  logout: () => Promise<void>;
  clearLocalData: () => void;
}
const Ctx = createContext<AuthCtx | null>(null);

async function restore(u: User): Promise<void> {
  let server = {};
  try { server = await api.prefs(); } catch { /* offline: local copies still work */ }
  initPrefs(u.id, server);
  const t = getPref<Theme | undefined>("theme", undefined);
  if (t === "light" || t === "dark" || t === "system") applyTheme(t);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    api.me()
      .then(async (u) => { await restore(u); setUser(u); })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onExpired = () => { setUser(null); resetPrefs(false); qc.clear(); };
    window.addEventListener("mm-unauthorized", onExpired);
    return () => window.removeEventListener("mm-unauthorized", onExpired);
  }, [qc]);

  const onAuthed = useCallback(async (u: User) => { await restore(u); setUser(u); }, []);

  const logout = useCallback(async () => {
    await flushPrefs();                       // make sure the database has the latest before we sign out
    try { await api.logout(); } catch { /* already signed out */ }
    resetPrefs(true);                         // do not leave this person's data in the browser
    setUser(null);
    qc.clear();
  }, [qc]);

  const clearLocalData = useCallback(() => { resetPrefs(true); qc.clear(); }, [qc]);

  return <Ctx.Provider value={{ user, loading, setUser, onAuthed, logout, clearLocalData }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}

export function RequireAuth() {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="boot" role="status"><span className="spinner" aria-hidden="true" /> Loading…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <Outlet />;
}

export function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <div className="boot" role="status"><span className="spinner" aria-hidden="true" /> Loading…</div>;
  if (user) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
