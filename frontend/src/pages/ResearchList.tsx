import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { usePref } from "../lib/prefs";
import { Skeleton } from "../components/Bits";
import { api, TERMINAL } from "../lib/api";
import { fmtDate, statusLabel } from "../lib/format";
import { useStartResearch, useTitle } from "../lib/hooks";

export default function ResearchList() {
  useTitle("Research");
  const qc = useQueryClient();
  const [query, setQuery] = usePref<string>("research_draft", "");
  const [filter, setFilter] = useState("");
  const runs = useQuery({ queryKey: ["research"], queryFn: api.research });
  const health = useQuery({ queryKey: ["health"], queryFn: api.health, staleTime: 60_000 });
  const start = useStartResearch();
  const del = useMutation({
    mutationFn: (id: string) => api.deleteRun(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["research"] }),
  });

  const submit = (e: FormEvent) => { e.preventDefault(); if (query.trim()) { start.mutate(query.trim(), { onSuccess: () => setQuery("") }); } };
  const rows = (runs.data ?? []).filter((r) => `${r.company ?? ""} ${r.query} ${r.note}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <>
      <h1 className="pagetitle">Research</h1>
      {health.data && !health.data.llm && (
        <div className="notice" role="alert"><strong>The language model is not configured.</strong> Add GROQ_API_KEY to your .env file and restart the server, or research runs will fail.</div>
      )}
      {health.data && health.data.llm && !health.data.search && (
        <div className="notice soft" role="status"><strong>Web search is off.</strong> Without TAVILY_API_KEY, research uses market figures only and reads no filings or news.</div>
      )}

      <form className="ask" onSubmit={submit}>
        <label htmlFor="rq" className="sr-only">Company name or NSE ticker</label>
        <input id="rq" value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)}
               placeholder="Company name or NSE ticker, for example Infosys" />
        <button type="submit" className="primary" disabled={start.isPending || !query.trim()}><FlaskConical size={18} aria-hidden="true" /> {start.isPending ? "Starting…" : "Research"}</button>
      </form>
      {start.isError && <p className="form-error" role="alert">{(start.error as Error).message}</p>}
      <p className="muted small">A run takes a few minutes. You can leave the page and come back.</p>

      <section aria-labelledby="hl">
        <div className="rowhead">
          <h2 id="hl" className="sectiontitle">Your research</h2>
          {(runs.data?.length ?? 0) > 3 && (
            <input type="search" aria-label="Filter your research" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} className="filter" />
          )}
        </div>
        {runs.isLoading && <Skeleton lines={4} height={22} />}
        {runs.isError && <p className="muted">Could not load your research.</p>}
        {runs.data && runs.data.length === 0 && <p className="empty-note">Nothing yet. Enter a company above to begin.</p>}
        {rows.length > 0 && (
          <table className="table">
            <thead><tr><th scope="col">Company</th><th scope="col">Status</th><th scope="col">Date</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link to={`/research/${r.id}`} className="strong">{r.company ?? r.query}</Link>
                    {r.note && <div className="muted small clip">{r.note}</div>}</td>
                  <td>{statusLabel(r.status)}</td>
                  <td>{fmtDate(r.created_at)}</td>
                  <td className="r">
                    <button type="button" className="linkbtn danger" disabled={!TERMINAL.includes(r.status) || del.isPending}
                            title={TERMINAL.includes(r.status) ? undefined : "Cancel it first"}
                            onClick={() => { if (window.confirm(`Delete the research on ${r.company ?? r.query}?`)) del.mutate(r.id); }}><Trash2 size={15} aria-hidden="true" /> Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {runs.data && runs.data.length > 0 && rows.length === 0 && <p className="muted">No research matches “{filter}”.</p>}
      </section>
    </>
  );
}
