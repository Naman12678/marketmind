import { useEffect, useReducer, useRef } from "react";
import type { Challenge, Claim, ResearchOutlook, ResearchResult } from "./api";
import { AGENTS } from "./format";

export type AgentStatus = "waiting" | "reading" | "done" | "debating" | "revised" | "failed";

export interface AgentView {
  status: AgentStatus;
  passages: number;
  stance: string;
  claims: Claim[];
  gaps: string[];
  error?: string;
}

export interface RunView {
  connected: boolean;
  stage: string;
  company?: { name: string; symbol: string; sector: string; industry: string };
  collected?: { facts: Array<{ id: string; text: string }>; documents: number; chunks: number; sources: Array<{ label: string; url: string }> };
  agents: Record<string, AgentView>;
  challenges: Challenge[];
  outlook?: ResearchOutlook;
  reportText: string;
  reportStarted: boolean;
  reportDone: boolean;
  result?: ResearchResult;
  finalStatus?: string;
  error?: string;
  ended: boolean;
}

export interface RunEvent { type: string; data: Record<string, unknown> }

export function initialView(): RunView {
  const agents: Record<string, AgentView> = {};
  for (const a of AGENTS) agents[a] = { status: "waiting", passages: 0, stance: "", claims: [], gaps: [] };
  return { connected: false, stage: "queued", agents, challenges: [], reportText: "", reportStarted: false, reportDone: false, ended: false };
}

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function reduce(state: RunView, ev: RunEvent): RunView {
  const d = ev.data as Raw;
  const withAgent = (name: string, patch: (a: AgentView) => AgentView): RunView => {
    const cur = state.agents[name];
    if (!cur) return state;
    return { ...state, agents: { ...state.agents, [name]: patch(cur) } };
  };
  switch (ev.type) {
    case "stage": return { ...state, stage: d.stage };
    case "company": return { ...state, company: { name: d.name, symbol: d.symbol, sector: d.sector ?? "", industry: d.industry ?? "" } };
    case "collected": return { ...state, collected: { facts: d.facts ?? [], documents: d.documents ?? 0, chunks: d.chunks ?? 0, sources: d.sources ?? [] } };
    case "agent_start": return withAgent(d.agent, (a) => ({ ...a, status: d.phase === "debate" ? "debating" : "reading", passages: d.phase === "debate" ? a.passages : d.passages ?? 0 }));
    case "agent_claim": return withAgent(d.agent, (a) => ({ ...a, claims: [...a.claims, { text: d.text, cite: d.cite ?? [] }] }));
    case "agent_done": return withAgent(d.agent, (a) => ({ ...a, status: d.error ? "failed" : "done", stance: d.stance ?? "", gaps: d.gaps ?? [], error: d.error }));
    case "challenge": return { ...state, challenges: [...state.challenges, { from: d.from, agent: d.agent, point: d.point, cite: d.cite ?? [] }] };
    case "revision": return withAgent(d.agent, (a) => ({ ...a, status: "revised", claims: d.claims ?? a.claims }));
    case "verified": return withAgent(d.agent, (a) => ({ ...a, claims: d.claims ?? a.claims }));
    case "outlook": return { ...state, outlook: d as ResearchOutlook };
    case "report_start": return { ...state, reportStarted: true };
    case "report_delta": return { ...state, reportStarted: true, reportText: state.reportText + (d.text ?? "") };
    case "report_done": return { ...state, reportStarted: true, reportDone: true, reportText: d.text ?? state.reportText };
    case "completed": return { ...state, result: d.result, finalStatus: d.status, stage: "done", ended: true };
    case "failed": return { ...state, error: d.error, finalStatus: "failed", ended: true };
    case "cancelled": return { ...state, finalStatus: "cancelled", ended: true };
    case "__connected": return { ...state, connected: true };
    case "__disconnected": return { ...state, connected: false };
    case "__end": return { ...state, ended: true };
    default: return state;
  }
}

export const EVENT_TYPES = ["stage", "company", "collected", "agent_start", "agent_claim", "agent_done", "challenge",
  "revision", "verified", "outlook", "report_start", "report_delta", "report_done", "completed", "failed", "cancelled"];

// How long to pause after showing each kind of event, so a live run reads like people talking.
const PACE_MS: Record<string, number> = { agent_claim: 650, challenge: 800, revision: 500 };

/**
 * Streams a run's events from the server and folds them into a view.
 * When `animate` is true (the run is live), claims and challenges are shown one at a time.
 * When false (an old run), everything appears at once.
 */
export function useRunStream(runId: string, animate: boolean): RunView {
  const [view, dispatch] = useReducer(reduce, undefined, initialView);
  const animateRef = useRef(animate);
  animateRef.current = animate;

  useEffect(() => {
    let stopped = false;
    const queue: RunEvent[] = [];
    let draining = false;

    const drain = async () => {
      if (draining) return;
      draining = true;
      while (queue.length && !stopped) {
        const ev = queue.shift()!;
        dispatch(ev);
        const wait = animateRef.current ? PACE_MS[ev.type] ?? 0 : 0;
        if (wait) await new Promise((r) => setTimeout(r, wait));
      }
      draining = false;
    };
    const push = (ev: RunEvent) => { queue.push(ev); void drain(); };

    const es = new EventSource(`/api/research/${encodeURIComponent(runId)}/events`);
    es.onopen = () => push({ type: "__connected", data: {} });
    es.onerror = () => push({ type: "__disconnected", data: {} });
    for (const type of EVENT_TYPES) {
      es.addEventListener(type, (e) => {
        try { push({ type, data: JSON.parse((e as MessageEvent).data) }); } catch { /* ignore malformed event */ }
      });
    }
    es.addEventListener("end", () => { push({ type: "__end", data: {} }); es.close(); });

    return () => { stopped = true; es.close(); };
  }, [runId]);

  return view;
}
