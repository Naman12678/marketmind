export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req<T>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  const res = await fetch(path, {
    method, keepalive,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      if (typeof j.detail === "string") msg = j.detail;
      else if (Array.isArray(j.detail)) msg = j.detail.map((d: { msg?: string }) => (d.msg ?? "").replace(/^Value error, /, "")).join(" ");
    } catch { /* keep status text */ }
    const authPath = path.startsWith("/api/auth/login") || path.startsWith("/api/auth/signup") ||
      path.startsWith("/api/auth/send-otp") || path.startsWith("/api/auth/verify-otp") ||
      path === "/api/auth/me" || path === "/api/auth/config";
    if (res.status === 401 && !authPath) window.dispatchEvent(new Event("mm-unauthorized"));
    throw new ApiError(res.status, msg || `Request failed (${res.status})`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export interface User { id: number; name: string; email: string; email_verified?: boolean; created_at: string }
export interface PrefEntry { value: unknown; at: number }
export interface SavedComparison { id: number; name: string; symbols: string[]; range: string; created_at: string }
export interface Profile extends User {
  research_total: number; research_completed: number; watchlist: number; comparisons: number; last_research: RunSummary | null;
}
export interface Quote { symbol: string; name: string; currency: string; price: number | null; change: number | null; change_pct: number | null }
export interface SearchHit { symbol: string; name: string; exchange: string }
export interface WatchItem { symbol: string; name: string; quote: Quote | null }
export interface FinancialRow { year: string; revenue: number | null; operating_income: number | null; net_income: number | null }
export interface StockDetail {
  symbol: string; name: string; sector: string; industry: string; website: string; summary: string;
  employees: number | null; stats: Record<string, number | null>; financials: FinancialRow[]; quote: Quote;
}
export interface Bar { t: string; c: number | null; v: number }
export interface NewsItem { title: string; publisher: string; url: string; published: string | number | null }
export interface Recommendation {
  symbol: string; name: string; sector: string; price: number | null;
  change_pct: number | null; return_1m_pct: number | null; return_3m_pct: number | null;
  above_sma20: boolean; volume_ratio: number | null; news_count: number;
  headline: NewsItem | null; score: number; tags: string[]; reason: string;
}
export interface CompareMetric {
  symbol: string; name: string; price: number | null; return_pct: number | null; volatility_pct: number | null;
  max_drawdown_pct: number | null; pe: number | null; pb: number | null; market_cap_cr: number | null;
  dividend_yield_pct: number | null; roe_pct: number | null;
}
export interface Compare { series: Array<Record<string, number | string | null>>; metrics: CompareMetric[] }

export interface Claim { text: string; cite: string[]; status?: string }
export interface Challenge { from?: string; agent: string; point: string; cite: string[] }
export interface Evidence { id: string; text: string; source: string; url?: string }
export interface ResearchOutlook {
  horizon: string;
  stance_label: string;
  bullish_pct: number;
  bearish_pct: number;
  confidence: "low" | "medium" | "high" | string;
  expected_return_pct: number;
  low_pct: number;
  high_pct: number;
  current_price: number | null;
  predicted_low: number | null;
  predicted_base: number | null;
  predicted_high: number | null;
  high_52w: number | null;
  low_52w: number | null;
  volatility_1y_pct: number | null;
  summary: string;
  upside_drivers: string[];
  downside_risks: string[];
}
export interface ResearchResult {
  company: { name: string; symbol: string; sector?: string };
  verdict?: { call: string; summary: string };
  report_markdown: string; body_markdown?: string; stances?: Record<string, string>;
  outlook?: ResearchOutlook;
  claims_verified: Record<string, Claim[]>; claims_flagged: Array<Claim & { agent: string }>;
  verification_counts: Record<string, number>; challenges: Challenge[]; gaps: string[];
  evidence: Record<string, Evidence>;
}
export interface RunSummary { id: string; query: string; status: string; company: string | null; created_at: string; note: string }
export interface Run extends RunSummary { updated_at: string; error: string | null; result: ResearchResult | null }

export const TERMINAL = ["completed", "completed_with_gaps", "failed", "cancelled"];

export const api = {
  me: () => req<User>("GET", "/api/auth/me"),
  authConfig: () => req<{ email_verification: boolean }>("GET", "/api/auth/config"),
  sendOtp: (email: string, name: string) =>
    req<{ ok: boolean; expires_in: number; cooldown: number }>("POST", "/api/auth/send-otp", { email, name }),
  verifyOtp: (email: string, code: string) =>
    req<{ ok: boolean; verification_token: string }>("POST", "/api/auth/verify-otp", { email, code }),
  login: (email: string, password: string) => req<User>("POST", "/api/auth/login", { email, password }),
  signup: (name: string, email: string, password: string, verification_token = "") =>
    req<User>("POST", "/api/auth/signup", { name, email, password, verification_token }),
  logout: () => req<void>("POST", "/api/auth/logout"),
  updateName: (name: string) => req<User>("PATCH", "/api/auth/me", { name }),
  changePassword: (current: string, next: string) => req<void>("POST", "/api/auth/password", { current, new: next }),
  deleteAccount: (password: string) => req<void>("POST", "/api/auth/delete", { password }),
  prefs: () => req<Record<string, PrefEntry>>("GET", "/api/prefs"),
  putPref: (key: string, value: unknown, at: number, keepalive = false) =>
    req<PrefEntry>("PUT", `/api/prefs/${encodeURIComponent(key)}`, { value, at }, keepalive),
  comparisons: () => req<SavedComparison[]>("GET", "/api/comparisons"),
  saveComparison: (name: string, symbols: string[], range: string) =>
    req<{ id: number }>("POST", "/api/comparisons", { name, symbols, range }),
  deleteComparison: (id: number) => req<void>("DELETE", `/api/comparisons/${id}`),
  profile: () => req<Profile>("GET", "/api/profile"),
  health: () => req<{ llm: boolean; search: boolean }>("GET", "/api/health"),

  indices: () => req<Quote[]>("GET", "/api/market/indices"),
  recommendations: (category: "all" | "momentum" | "news" = "all", limit = 6) =>
    req<Recommendation[]>("GET", `/api/market/recommendations?category=${category}&limit=${limit}`),
  search: (q: string) => req<SearchHit[]>("GET", `/api/market/search?q=${encodeURIComponent(q)}`),
  stock: (sym: string) => req<StockDetail>("GET", `/api/market/stock/${encodeURIComponent(sym)}`),
  history: (sym: string, range: string) => req<Bar[]>("GET", `/api/market/stock/${encodeURIComponent(sym)}/history?range=${range}`),
  news: (sym: string) => req<NewsItem[]>("GET", `/api/market/stock/${encodeURIComponent(sym)}/news`),
  compare: (syms: string[], range: string) => req<Compare>("GET", `/api/market/compare?symbols=${encodeURIComponent(syms.join(","))}&range=${range}`),

  watchlist: () => req<WatchItem[]>("GET", "/api/watchlist"),
  watchAdd: (symbol: string, name: string) => req<{ symbol: string }>("POST", "/api/watchlist", { symbol, name }),
  watchRemove: (symbol: string) => req<void>("DELETE", `/api/watchlist/${encodeURIComponent(symbol)}`),

  research: () => req<RunSummary[]>("GET", "/api/research"),
  startResearch: (query: string) => req<{ run_id: string }>("POST", "/api/research", { query }),
  run: (id: string) => req<Run>("GET", `/api/research/${id}`),
  deleteRun: (id: string) => req<void>("DELETE", `/api/research/${id}`),
  cancelRun: (id: string) => req<{ ok: boolean }>("POST", `/api/research/${id}/cancel`),
  saveNote: (id: string, note: string) => req<{ note: string }>("PATCH", `/api/research/${id}`, { note }),
};
