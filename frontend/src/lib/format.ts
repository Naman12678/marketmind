export const AGENTS = ["bull", "bear", "quant", "macro", "risk"] as const;
export type AgentKey = (typeof AGENTS)[number];

export const ROLES: Record<string, string> = {
  bull: "Bull researcher", bear: "Bear researcher", quant: "Quantitative analyst",
  macro: "Macroeconomic analyst", risk: "Risk manager",
};
export const ROLE_BRIEF: Record<string, string> = {
  bull: "Makes the case for upside", bear: "Makes the case for downside", quant: "Reads the numbers",
  macro: "Links the economy to the company", risk: "Looks for what could break",
};
export const STAGES: Array<[string, string]> = [
  ["resolving", "Finding the company"],
  ["collecting", "Gathering data and documents"],
  ["analysing", "Analysts at work"],
  ["debating", "Debate round"],
  ["verifying", "Checking claims"],
  ["reporting", "Writing the note"],
];
export const CLAIM_STATUS: Record<string, string> = {
  ok: "Verified", no_citation: "No citation", bad_citation: "Citation not found", number_not_found: "Number not in source",
};
export const RUN_STATUS: Record<string, string> = {
  queued: "Queued", completed: "Completed", completed_with_gaps: "Completed with gaps", failed: "Failed", cancelled: "Cancelled",
};
export function statusLabel(status: string): string {
  return RUN_STATUS[status] ?? "Running";
}

export function fmtPrice(v: number | null | undefined): string {
  return v == null ? "–" : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function fmtChange(change: number | null, pct: number | null): string {
  if (change == null || pct == null) return "–";
  const sign = change > 0 ? "+" : change < 0 ? "−" : "";
  return `${sign}${Math.abs(change).toFixed(2)} (${sign}${Math.abs(pct).toFixed(2)}%)`;
}
export function fmtNum(v: number | null | undefined, suffix = "", digits = 2): string {
  return v == null ? "–" : `${v.toLocaleString("en-IN", { maximumFractionDigits: digits })}${suffix}`;
}
export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
export function dirClass(v: number | null | undefined): string {
  return v == null || v === 0 ? "flat" : v > 0 ? "up" : "down";
}
