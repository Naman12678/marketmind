import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type SearchHit } from "../lib/api";

interface Props {
  onSelect: (hit: SearchHit) => void;
  placeholder?: string;
  label: string;
  className?: string;
}

export default function SearchBox({ onSelect, placeholder, label, className }: Props) {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();

  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const q = useQuery({ queryKey: ["search", term], queryFn: () => api.search(term), enabled: term.length >= 2, staleTime: 600_000 });
  const hits = q.data ?? [];
  const show = open && term.length >= 2;

  const pick = (hit: SearchHit) => {
    setText(""); setTerm(""); setOpen(false); setActive(-1);
    onSelect(hit);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && show && hits.length) { e.preventDefault(); pick(hits[active >= 0 ? active : 0]); }
    else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div className={`searchbox ${className ?? ""}`}>
      <input
        type="search" role="combobox" aria-label={label} aria-expanded={show} aria-controls={listId}
        aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        placeholder={placeholder ?? "Search a company or ticker"} value={text} autoComplete="off"
        onChange={(e) => { setText(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey}
      />
      {show && (
        <ul id={listId} role="listbox" className="suggest">
          {q.isFetching && !hits.length && <li className="suggest-note">Searching…</li>}
          {q.isError && <li className="suggest-note">Search is unavailable right now.</li>}
          {!q.isFetching && !q.isError && !hits.length && <li className="suggest-note">No NSE or BSE match.</li>}
          {hits.map((h, i) => (
            <li key={h.symbol} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                className={i === active ? "active" : ""} onMouseDown={(e) => { e.preventDefault(); pick(h); }}>
              <span className="suggest-name">{h.name}</span>
              <span className="suggest-sym">{h.symbol}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
