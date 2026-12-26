import Verdict from "../components/Verdict";
import ReportPanel from "../components/IpoPanel";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Gmp = { value: number; url: string } | null;
type Ipo = Record<"name" | "symbol" | "type" | "open" | "close" | "price" | "shares" | "subscribed" | "listing", string | null>;
type List = { items: Ipo[]; source: string; retrieved_at: string };
const TABS = ["current", "upcoming", "past"] as const;

function Card({ ipo, onResearch }: { ipo: Ipo; onResearch: (name: string) => void }) {
  const [gmp, setGmp] = useState<Gmp | undefined>(undefined);
  const [state, setState] = useState("");
  const check = () => {
    setState("Checking…");
    call<{ gmp: Gmp }>(`/api/ipos/gmp?name=${encodeURIComponent(ipo.name ?? "")}`)
      .then((r) => { setGmp(r.gmp); setState(""); }).catch((e) => setState(e.message));
  };
  const facts = [["Price", ipo.price], ["Opens", ipo.open], ["Closes", ipo.close], ["Shares offered", ipo.shares],
    ["Subscribed", ipo.subscribed && `${Number(ipo.subscribed).toFixed(2)}×`], ["Listing", ipo.listing]];
  return (
    <article className="ipocard">
      <header><h3>{ipo.name}</h3><span className="badge">{ipo.type}</span></header>
      <dl>{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="small">
        {state || (gmp === undefined ? <button type="button" onClick={check}>Show GMP</button>
          : gmp ? <><b className={gmp.value < 0 ? "down" : "up"}>GMP ₹{gmp.value}</b> <a href={gmp.url} target="_blank" rel="noreferrer">source</a> <span className="muted">unofficial</span></>
          : <span className="muted">No GMP found</span>)}
      </p>
      <button type="button" className="primary" onClick={() => onResearch(ipo.name ?? "")}>Research</button>
    </article>
  );
}

type Claim = { text: string; cite: string[]; status: string };
type Run = {
  id: string; company: string; status: string; error?: string; progress: string[];
  document?: { url: string; type: string; official: boolean };
  context?: Parameters<typeof ReportPanel>[0]["context"];
  report?: {
    verdict?: { call: string; summary: string };
    score?: Parameters<typeof ReportPanel>[0]["score"];
    findings: Record<string, { role: string; stance: string; claims: Claim[]; final?: Record<string, string> }>;
    challenges: { from: string; agent: string; point: string }[];
    gaps: string[]; pages_read: number;
    gmp?: Gmp; evidence: Record<string, { url: string; source: string }>;
  };
};

async function call<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : res.statusText);
  return data as T;
}

export default function Ipos() {
  const [history, setHistory] = useState<Run[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [company, setCompany] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]>("current");
  const [lists, setLists] = useState<Record<string, List | string>>({});
  const [q, setQ] = useState("");

  useEffect(() => {
    if (lists[tab]) return;
    call<List>(`/api/ipos/market/${tab}`).then((d) => setLists((l) => ({ ...l, [tab]: d })))
      .catch((e) => setLists((l) => ({ ...l, [tab]: e.message })));
  }, [tab, lists]);
  const list = lists[tab];
  const research = (name: string) => {
    setError("");
    call<{ id: string }>("/api/ipo-research", { company: name }).then((r) => open(r.id))
      .then(() => document.getElementById("ipo-result")?.scrollIntoView({ behavior: "smooth" }))
      .catch((x) => setError(x.message));
  };
  const open = useCallback((id: string) => call<Run>(`/api/ipo-research/${id}`).then(setRun).catch((e) => setError(e.message)), []);

  useEffect(() => {
    call<Run[]>("/api/ipo-research").then(setHistory).catch(() => {});
  }, []);

  useEffect(() => {
    if (run?.status !== "running") return;
    const t = setTimeout(() => void open(run.id), 3000);
    return () => clearTimeout(t);
  }, [run, open]);

  const report = run?.report;
  return (
    <>
      <h1 className="pagetitle">IPO Intelligence</h1>
      <p className="muted">Tap Research. The offer document is found and checked, then five analysts debate it. Research only, not advice.</p>
      {error && <p role="alert">{error}</p>}

      <div className="ipotabs">
        {TABS.map((t) => <button type="button" key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
        <input aria-label="Search IPOs" placeholder="Search company" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!list ? <p role="status">Loading IPOs…</p> : typeof list === "string" ? <p role="alert">{list}</p> : <>
        <p className="muted small">Source: {list.source}, {new Date(list.retrieved_at).toLocaleString()}</p>
        {list.items.length === 0 && <p>No {tab} IPOs found.</p>}
        <div className="ipogrid">{list.items.filter((i) => i.name?.toLowerCase().includes(q.toLowerCase()))
          .map((i) => <Card key={`${i.name}${i.open}`} ipo={i} onResearch={research} />)}</div>
      </>}

      <form onSubmit={(e: FormEvent) => { e.preventDefault(); research(company); }} className="ipoform">
        <input aria-label="Company name" placeholder="Research any IPO by company name" value={company} onChange={(e) => setCompany(e.target.value)} required />
        <button type="submit" disabled={run?.status === "running"}>Research</button>
      </form>

      {history.length > 0 && <div className="chips">{history.map((h) => (
        <button type="button" className="chip" key={h.id} onClick={() => void open(h.id)}>{h.company}</button>))}</div>}

      {run && <section id="ipo-result" aria-live="polite">
        <h2>{run.company}: {run.status}</h2>
        {run.status === "running" && <p>{run.progress.at(-1) ?? "Starting"}…</p>}
        {run.document && <p><a href={run.document.url} target="_blank" rel="noreferrer">{run.document.type} used</a> <span className="badge">{run.document.official ? "Exchange or SEBI" : "Other site"}</span></p>}
        {run.error && <p role="alert">{run.error}</p>}
        {report?.verdict && <Verdict v={report.verdict} />}
        <details key={run.id} className="fullreport" open={!report?.verdict}><summary>Full research</summary>
        {run.context && <ReportPanel context={run.context} score={report?.score} />}
        {report && <>
          <p className="muted small">{report.pages_read} pages read</p>
          {Object.entries(report.findings).map(([k, f]) => (
            <details key={k} className="ipocard" open>
              <summary className="strong">{f.role}</summary>
              <p>{f.stance}</p>
              {f.final && <p><b>Final ({f.final.confidence} confidence):</b> {f.final.position} {f.final.response} {f.final.changed}</p>}
              <ul>{f.claims.map((c, i) => (
                <li key={i}>{c.text} {c.cite.map((id) => report.evidence[id] && <a key={id} href={report.evidence[id].url} target="_blank" rel="noreferrer" title={report.evidence[id].source}>[{id}] </a>)}
                  {c.status !== "ok" && <span className="muted small">(unverified: {c.status.replaceAll("_", " ")})</span>}</li>))}
              </ul>
            </details>))}
          <h3>Debate</h3>
          <ul>{report.challenges.map((c, i) => <li key={i}><b>{c.from} → {c.agent}:</b> {c.point}</li>)}</ul>
          <h3>Unresolved and missing</h3>
          <ul>{report.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
        </>}
        </details>
      </section>}
    </>
  );
}
