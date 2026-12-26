import Verdict from "../components/Verdict";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Download, Printer, TrendingDown, TrendingUp, Trash2 } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AGENT_META, AgentBadge } from "../lib/agents";
import { NoteView, StreamingNote } from "../components/NoteView";
import { api, TERMINAL, type Claim, type ResearchOutlook, type Run } from "../lib/api";
import { AGENTS, CLAIM_STATUS, ROLES, ROLE_BRIEF, STAGES, fmtDate, fmtPrice, statusLabel } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { useRunStream, type AgentView, type RunView } from "../lib/runStream";

function StageBar({ view, live }: { view: RunView; live: boolean }) {
  const idx = STAGES.findIndex(([k]) => k === view.stage);
  const allDone = view.stage === "done" || (view.ended && view.finalStatus !== "failed" && view.finalStatus !== "cancelled");
  const pct = allDone ? 100 : Math.max(0, idx) / STAGES.length * 100 + (view.ended ? 0 : 100 / STAGES.length / 2);
  return (
    <>
    <div className="progressbar" role="progressbar" aria-label="Research progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <span style={{ width: `${pct}%` }} />
    </div>
    <ol className="stages" aria-label="Progress">
      {STAGES.map(([key, label], i) => {
        const state = allDone || i < idx ? "done" : i === idx && !view.ended ? "now" : "";
        return <li key={key} className={state} aria-current={state === "now" ? "step" : undefined}>{label}</li>;
      })}
      {!live && !view.ended && <li className="sr-only">Loading the saved run</li>}
    </ol>
    </>
  );
}

function ClaimItem({ claim }: { claim: Claim }) {
  return (
    <li className="claim">
      <p>{claim.text}</p>
      <div className="claim-meta">
        {claim.cite.length > 0 && <span className="muted small">Cites {claim.cite.join(", ")}</span>}
        {claim.status && (
          <span className={`badge ${claim.status === "ok" ? "ok" : "flag"}`}>
            {claim.status === "ok" ? "Verified" : CLAIM_STATUS[claim.status] ?? claim.status}
          </span>
        )}
      </div>
    </li>
  );
}

function agentStatusText(a: AgentView): string {
  switch (a.status) {
    case "waiting": return "Waiting for a turn";
    case "reading": return a.passages ? `Reading ${a.passages} passages` : "Reading the market figures";
    case "debating": return "Reading the others’ claims";
    case "revised": return "Revised after the debate";
    case "failed": return `Could not finish${a.error ? `: ${a.error}` : ""}`;
    default: return "Finished";
  }
}

function AgentCard({ name, a }: { name: string; a: AgentView }) {
  const busy = a.status === "reading" || a.status === "debating";
  return (
    <article className={`agent ${a.status}`} aria-labelledby={`ag-${name}`} style={{ ["--ac" as string]: AGENT_META[name]?.color }}>
      <header className="agent-head">
        <AgentBadge name={name} />
        <div>
          <h3 id={`ag-${name}`}>{ROLES[name]}</h3>
          <p className="muted small">{ROLE_BRIEF[name]}</p>
        </div>
      </header>
      <p className={`agent-status ${busy ? "busy" : ""}`} role="status">
        {agentStatusText(a)}{busy && <span className="dots" aria-hidden="true"><i /><i /><i /></span>}
      </p>
      {a.stance && <p className="stance">{a.stance}</p>}
      {a.claims.length > 0 && <ul className="claims">{a.claims.map((c, i) => <ClaimItem key={`${i}-${c.text.slice(0, 24)}`} claim={c} />)}</ul>}
      {a.gaps.length > 0 && a.status !== "waiting" && (
        <details className="gaps"><summary>Evidence it wanted but did not find ({a.gaps.length})</summary>
          <ul>{a.gaps.map((g) => <li key={g}>{g}</li>)}</ul></details>
      )}
    </article>
  );
}

function fmtSignedPct(v: number): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(1)}%`;
}

function OutlookCard({ outlook }: { outlook: ResearchOutlook }) {
  const span = Math.max(0.01, outlook.high_pct - outlook.low_pct);
  const currentPos = Math.max(0, Math.min(100, ((0 - outlook.low_pct) / span) * 100));
  const basePos = Math.max(0, Math.min(100, ((outlook.expected_return_pct - outlook.low_pct) / span) * 100));
  const leanCls = outlook.bullish_pct >= 60 ? "up" : outlook.bullish_pct <= 40 ? "down" : "flat";
  const expCls = outlook.expected_return_pct > 0 ? "up" : outlook.expected_return_pct < 0 ? "down" : "flat";

  return (
    <section aria-labelledby="outlook-h" className="outlook-card">
      <div className="outlook-head">
        <div>
          <h2 id="outlook-h" className="sectiontitle">Outlook &amp; scenario range</h2>
          <p className="muted small">{outlook.summary}</p>
        </div>
        <div className="outlook-pills">
          <span className={`pill ${leanCls === "up" ? "okp" : leanCls === "down" ? "bad" : "running"}`}>{outlook.stance_label}</span>
          <span className="pill muted-pill">{outlook.horizon}</span>
          <span className="pill muted-pill">{outlook.confidence} confidence</span>
        </div>
      </div>

      <div className="outlook-grid">
        <div className="outlook-panel">
          <div className="outlook-split-labels">
            <span className="up strong"><TrendingUp size={15} aria-hidden="true" /> Bullish {outlook.bullish_pct}%</span>
            <span className="down strong">Bearish {outlook.bearish_pct}% <TrendingDown size={15} aria-hidden="true" /></span>
          </div>
          <div className="outlook-bar" role="img" aria-label={`Bullish ${outlook.bullish_pct} percent, bearish ${outlook.bearish_pct} percent`}>
            <span className="bar-bull" style={{ width: `${outlook.bullish_pct}%` }} />
            <span className="bar-bear" style={{ width: `${outlook.bearish_pct}%` }} />
          </div>
          <div className="outlook-exp">
            <span className="muted small">Estimated near-term move</span>
            <span className={`num outlook-big ${expCls}`}>{fmtSignedPct(outlook.expected_return_pct)}</span>
          </div>
        </div>

        <div className="outlook-panel">
          <div className="outlook-range-labels num">
            <div>
              <span className="muted small">Predicted low</span>
              <strong className="down">{outlook.predicted_low != null ? `₹${fmtPrice(outlook.predicted_low)}` : fmtSignedPct(outlook.low_pct)}</strong>
              <span className="small down">{fmtSignedPct(outlook.low_pct)}</span>
            </div>
            {outlook.current_price != null && (
              <div className="center">
                <span className="muted small">Current</span>
                <strong>₹{fmtPrice(outlook.current_price)}</strong>
                {outlook.predicted_base != null && <span className="small muted">Base ₹{fmtPrice(outlook.predicted_base)}</span>}
              </div>
            )}
            <div className="right">
              <span className="muted small">Predicted high</span>
              <strong className="up">{outlook.predicted_high != null ? `₹${fmtPrice(outlook.predicted_high)}` : fmtSignedPct(outlook.high_pct)}</strong>
              <span className="small up">{fmtSignedPct(outlook.high_pct)}</span>
            </div>
          </div>

          <div className="range-track" aria-label="Predicted price range">
            <span className="range-fill" />
            <span className="range-marker base" style={{ left: `${basePos}%` }} title={`Estimated base (${fmtSignedPct(outlook.expected_return_pct)})`} />
            <span className="range-marker now" style={{ left: `${currentPos}%` }} title="Current price (0%)" />
          </div>
          <div className="range-legend muted small">
            <span><i className="dot now" /> Current</span>
            <span><i className="dot base" /> Base estimate</span>
            {outlook.volatility_1y_pct != null && <span>1Y volatility: {outlook.volatility_1y_pct.toFixed(1)}%</span>}
          </div>
        </div>
      </div>

      {(outlook.upside_drivers.length > 0 || outlook.downside_risks.length > 0) && (
        <div className="outlook-factors">
          {outlook.upside_drivers.length > 0 && (
            <div>
              <h3 className="up">Key upside drivers</h3>
              <ul>{outlook.upside_drivers.map((d) => <li key={d}>{d}</li>)}</ul>
            </div>
          )}
          {outlook.downside_risks.length > 0 && (
            <div>
              <h3 className="down">Key downside risks</h3>
              <ul>{outlook.downside_risks.map((d) => <li key={d}>{d}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      <p className="outlook-disclaimer muted small">
        AI-generated scenario estimate based on verified bull/bear debate and historical volatility. Not guaranteed and not investment advice.
      </p>
    </section>
  );
}

function Room({ run }: { run: Run }) {
  const [live] = useState(() => !TERMINAL.includes(run.status));
  const view = useRunStream(run.id, live);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState("");
  const noteRef = useRef<HTMLElement | null>(null);
  const scrolled = useRef(false);
  const running = live && !view.ended;
  const title = view.company?.name ?? run.company ?? run.query;

  useEffect(() => { if (live && view.ended) void qc.invalidateQueries({ queryKey: ["research"] }); }, [live, view.ended, qc]);
  useEffect(() => {
    if (live && view.reportStarted && !scrolled.current) {
      scrolled.current = true;
      noteRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [live, view.reportStarted]);

  const cancel = useMutation({ mutationFn: () => api.cancelRun(run.id) });
  const del = useMutation({
    mutationFn: () => api.deleteRun(run.id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["research"] }); navigate("/research"); },
  });
  const note = useMutation({
    mutationFn: (text: string) => api.saveNote(run.id, text),
    onSuccess: () => { setSaved("Saved"); void qc.invalidateQueries({ queryKey: ["research"] }); },
    onError: () => setSaved("Could not save"),
  });

  const result = view.result ?? (!live ? run.result : null) ?? undefined;
  const outlook = view.outlook ?? result?.outlook;
  const finalStatus = view.finalStatus ?? (live ? undefined : run.status);
  const failedMessage = view.error ?? (!live && run.status === "failed" ? run.error : null);
  const analysing = !["queued", "resolving", "collecting"].includes(view.stage) || view.ended;
  const allClaims = AGENTS.flatMap((a) => view.agents[a].claims);
  const checked = allClaims.filter((c) => c.status);
  const okCount = checked.filter((c) => c.status === "ok").length;
  const done = view.ended && !!result;

  useTitle(title);

  return (
    <>
      <header className="room-head">
        <div>
          <p className="crumb"><Link to="/research">Research</Link></p>
          <h1 className="pagetitle">{title}</h1>
          <p className="muted">
            Asked for “{run.query}” on {fmtDate(run.created_at)}.{" "}
            <span className={`pill ${running ? "running" : finalStatus === "failed" || finalStatus === "cancelled" ? "bad" : "okp"}`}>
              {running ? "Running" : statusLabel(finalStatus ?? run.status)}
            </span>
            {live && !view.connected && !view.ended && <span className="muted small"> Reconnecting…</span>}
          </p>
        </div>
        <div className="room-actions">
          {running && <button type="button" className="secondary" disabled={cancel.isPending || cancel.isSuccess} onClick={() => cancel.mutate()}>
            <Ban size={17} aria-hidden="true" /> {cancel.isSuccess ? "Cancelling…" : "Cancel"}</button>}
          {done && <a className="secondary btnlink" href={`/api/research/${run.id}/report.md`} download><Download size={17} aria-hidden="true" /> Download</a>}
          {done && <button type="button" className="secondary" onClick={() => window.print()}><Printer size={17} aria-hidden="true" /> Print</button>}
          {!running && !confirmDelete && <button type="button" className="secondary danger" onClick={() => setConfirmDelete(true)}><Trash2 size={17} aria-hidden="true" /> Delete</button>}
          {confirmDelete && (
            <span className="confirm">Delete this research?{" "}
              <button type="button" className="linkbtn danger" disabled={del.isPending} onClick={() => del.mutate()}>Yes, delete</button>{" "}
              <button type="button" className="linkbtn" onClick={() => setConfirmDelete(false)}>Keep it</button></span>
          )}
        </div>
      </header>
      {cancel.isError && <p className="form-error" role="alert">{(cancel.error as Error).message}</p>}

      <StageBar view={view} live={live} />

      {failedMessage && (
        <div className="notice" role="alert">
          <strong>The research stopped.</strong> {failedMessage}
          <p className="small">Check the company name, and that GROQ_API_KEY is set in your .env file.</p>
        </div>
      )}
      {finalStatus === "cancelled" && <div className="notice" role="status"><strong>You cancelled this research.</strong> Nothing was saved beyond what is shown here.</div>}

      {result?.verdict && <Verdict v={result.verdict} />}
      <details className="fullreport" open={!result?.verdict}>
        <summary>Full research</summary>
      {view.collected && (
        <section aria-labelledby="ev" className="evidence-box">
          <h2 id="ev" className="sectiontitle">Evidence gathered</h2>
          <p>
            {view.collected.facts.length} market figures, {view.collected.documents} web documents
            ({view.collected.chunks} passages).
            {view.collected.documents === 0 && " No documents were read, so the analysts rely on market figures only."}
          </p>
          <details>
            <summary>See the sources</summary>
            <ul className="srclist">
              {view.collected.sources.map((s) => (
                <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a></li>
              ))}
              {view.collected.facts.map((f) => <li key={f.id} className="muted"><span className="num">{f.id}</span> {f.text}</li>)}
            </ul>
          </details>
        </section>
      )}

      {analysing && (
        <section aria-labelledby="an">
          <h2 id="an" className="sectiontitle">The analysts</h2>
          <div className="agents">{AGENTS.map((n) => <AgentCard key={n} name={n} a={view.agents[n]} />)}</div>
        </section>
      )}

      {view.challenges.length > 0 && (
        <section aria-labelledby="db">
          <h2 id="db" className="sectiontitle">The debate</h2>
          <ul className="debate">
            {view.challenges.map((c, i) => (
              <li key={i} style={{ ["--ac" as string]: AGENT_META[c.from ?? ""]?.color }}>
                <p className="who"><AgentBadge name={c.from ?? ""} size={14} /><span>{ROLES[c.from ?? ""] ?? "An analyst"}</span> challenges <span>{ROLES[c.agent] ?? c.agent}</span></p>
                <p>{c.point}</p>
                {c.cite.length > 0 && <p className="muted small">Cites {c.cite.join(", ")}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {checked.length > 0 && (
        <p className="verify-line" role="status">
          Claim check: {okCount} of {checked.length} claims matched their sources.
          {checked.length - okCount > 0 && ` ${checked.length - okCount} were left out of the note.`}
        </p>
      )}

      {outlook && <OutlookCard outlook={outlook} />}

      {view.reportStarted && (
        <section aria-labelledby="nt" ref={noteRef} className="note-section">
          <h2 id="nt" className="sectiontitle">The note</h2>
          {result && view.reportDone ? <NoteView markdown={result.body_markdown ?? view.reportText} evidence={result.evidence} />
            : <StreamingNote markdown={view.reportText || "Writing…"} />}
          {result && (result.gaps.length > 0 || result.claims_flagged.length > 0) && (
            <div className="limits">
              <h3>What this note could not confirm</h3>
              {result.gaps.length > 0 && <ul>{result.gaps.map((g) => <li key={g}>{g}</li>)}</ul>}
              {result.claims_flagged.length > 0 && (
                <>
                  <p>Left out because they failed the checks:</p>
                  <ul>{result.claims_flagged.map((c, i) => (
                    <li key={i}>{ROLES[c.agent] ?? c.agent}: {c.text} ({CLAIM_STATUS[c.status ?? ""] ?? c.status})</li>
                  ))}</ul>
                </>
              )}
            </div>
          )}
          <p className="fine">For information only. This is not investment advice.</p>
        </section>
      )}

      </details>

      {done && (
        <section aria-labelledby="mn" className="mynotes">
          <h2 id="mn" className="sectiontitle">Your notes</h2>
          <label htmlFor="usernote" className="sr-only">Your notes on this research</label>
          <textarea id="usernote" rows={4} defaultValue={run.note} maxLength={5000}
                    placeholder="Add your own thoughts. They are saved when you click away."
                    onChange={() => setSaved("")}
                    onBlur={(e) => { if (e.target.value !== run.note) { run.note = e.target.value; note.mutate(e.target.value); } }} />
          <p className="muted small" role="status">{saved}</p>
        </section>
      )}
    </>
  );
}

export default function ResearchRoom() {
  const { id = "" } = useParams();
  const run = useQuery({ queryKey: ["run", id], queryFn: () => api.run(id), retry: false, staleTime: Infinity, gcTime: 0 });
  if (run.isLoading) return <p className="muted" role="status">Opening the research…</p>;
  if (run.isError || !run.data) {
    return <div className="notice" role="alert"><strong>That research was not found.</strong> It may have been deleted. <Link to="/research">Back to your research</Link></div>;
  }
  return <Room key={id} run={run.data} />;
}
