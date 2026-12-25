import { useMemo, useState } from "react";
import type { Evidence } from "../lib/api";
import { buildNote, sanitizeMarkdown } from "../lib/note";

/** The finished note: numbered citations on the left, the sources they point to in the margin. */
export function NoteView({ markdown, evidence }: { markdown: string; evidence: Record<string, Evidence> }) {
  const built = useMemo(() => buildNote(markdown, evidence), [markdown, evidence]);
  const [openSet, setOpenSet] = useState<Set<number>>(new Set());
  const [flash, setFlash] = useState<number | null>(null);

  const reveal = (n: number) => {
    setOpenSet((s) => new Set(s).add(n));
    setFlash(n);
    setTimeout(() => setFlash(null), 1400);
    setTimeout(() => document.getElementById(`src-${n}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 30);
  };
  const toggle = (n: number) => setOpenSet((s) => { const c = new Set(s); if (c.has(n)) c.delete(n); else c.add(n); return c; });

  return (
    <div className="note-grid">
      <article className="note" onClick={(e) => {
        const a = (e.target as HTMLElement).closest<HTMLElement>("[data-src]");
        if (a) { e.preventDefault(); reveal(Number(a.dataset.src)); }
      }} dangerouslySetInnerHTML={{ __html: built.html }} />
      <aside className="margin" aria-labelledby="sources-title">
        <h3 id="sources-title" className="margin-title">Sources</h3>
        {!built.sources.length && <p className="muted">The note cites no sources.</p>}
        {built.sources.map(({ n, id, evidence: ev }) => {
          const market = id.startsWith("M");
          const isOpen = openSet.has(n);
          return (
            <div key={id} id={`src-${n}`} className={`source ${flash === n ? "flash" : ""}`}>
              <button type="button" aria-expanded={isOpen} onClick={() => toggle(n)}>
                <span className="src-n">{n}</span>{market ? ev.text : ev.source}
              </button>
              {isOpen && (
                <div className="src-body">
                  {market ? ev.source : ev.text}
                  {ev.url && /^https?:\/\//i.test(ev.url) && (
                    <div><a href={ev.url} target="_blank" rel="noopener noreferrer">Open the page</a></div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </aside>
    </div>
  );
}

/** The note while it is still being written: plain rendering, citations left as typed. */
export function StreamingNote({ markdown }: { markdown: string }) {
  const html = useMemo(() => sanitizeMarkdown(markdown), [markdown]);
  return <article className="note streaming" aria-busy="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
