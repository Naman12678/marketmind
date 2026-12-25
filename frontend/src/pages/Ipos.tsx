import { FormEvent, useCallback, useEffect, useState } from "react";

type Claim = { text: string; cite: string[]; status: string };
type Run = {
  id: string; company: string; status: string; error?: string; progress: string[];
  report?: {
    findings: Record<string, { role: string; stance: string; claims: Claim[] }>;
    challenges: { from: string; agent: string; point: string }[];
    gaps: string[]; pages_read: number;
    evidence: Record<string, { url: string; source: string }>;
  };
};

async function call<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : res.statusText);
  return data as T;
}

export default function Ipos() {
  const [filings, setFilings] = useState<{ title: string; url: string }[] | null>(null);
  const [history, setHistory] = useState<Run[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [company, setCompany] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  const open = useCallback((id: string) => call<Run>(`/api/ipo-research/${id}`).then(setRun).catch((e) => setError(e.message)), []);

  useEffect(() => {
    call<{ title: string; url: string }[]>("/api/ipos").then(setFilings).catch((e) => { setError(e.message); setFilings([]); });
    call<Run[]>("/api/ipo-research").then(setHistory).catch(() => {});
  }, []);

  useEffect(() => {
    if (run?.status !== "running") return;
    const t = setTimeout(() => void open(run.id), 3000);
    return () => clearTimeout(t);
  }, [run, open]);

  const start = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    call<{ id: string }>("/api/ipo-research", { company, url }).then((r) => open(r.id)).catch((x) => setError(x.message));
  };

  const report = run?.report;
  return (
    <>
      <h1 className="pagetitle">IPO Intelligence</h1>
      <p className="muted">Pick an official filing and five analysts will research and debate it. Research only, not advice.</p>
      {error && <p role="alert">{error}</p>}

      <h2>Official filings found</h2>
      {filings === null ? <p role="status">Searching SEBI, NSE and BSE…</p> : filings.length === 0 ? <p className="muted">None found. Paste a link below.</p> : (
        <ul>{filings.map((f) => (
          <li key={f.url}>
            <a href={f.url} target="_blank" rel="noreferrer">{f.title}</a>{" "}
            <button type="button" onClick={() => { setUrl(f.url); setCompany(f.title); }}>Select</button>
          </li>))}
        </ul>
      )}

      <form onSubmit={start} className="chips">
        <input aria-label="Company name" placeholder="Company name" value={company} onChange={(e) => setCompany(e.target.value)} required />
        <input aria-label="Offer document PDF link" placeholder="Offer document PDF link" type="url" value={url} onChange={(e) => setUrl(e.target.value)} required />
        <button type="submit" disabled={run?.status === "running"}>Analyse IPO</button>
      </form>

      {history.length > 0 && <div className="chips">{history.map((h) => (
        <button type="button" className="chip" key={h.id} onClick={() => void open(h.id)}>{h.company}</button>))}</div>}

      {run && <section aria-live="polite">
        <h2>{run.company}: {run.status}</h2>
        {run.status === "running" && <p>{run.progress.at(-1) ?? "Starting"}…</p>}
        {run.error && <p role="alert">{run.error}</p>}
        {report && <>
          <p className="muted small">{report.pages_read} pages read</p>
          {Object.entries(report.findings).map(([k, f]) => (
            <details key={k} open>
              <summary className="strong">{f.role}</summary>
              <p>{f.stance}</p>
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
      </section>}
    </>
  );
}
