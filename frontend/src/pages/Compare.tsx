import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookmarkPlus, Trash2, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Skeleton } from "../components/Bits";
import { CompareChart, LINE_COLORS } from "../components/Charts";
import SearchBox from "../components/SearchBox";
import { api } from "../lib/api";
import { fmtNum } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { usePref } from "../lib/prefs";

const RANGES = ["3m", "6m", "1y", "5y"];
export interface CompareSelection { symbols: string[]; range: string }
export const EMPTY_COMPARE: CompareSelection = { symbols: [], range: "1y" };

export default function Compare() {
  useTitle("Compare");
  const qc = useQueryClient();
  const [sel, setSel] = usePref<CompareSelection>("compare", EMPTY_COMPARE);
  const [params, setParams] = useSearchParams();
  const [name, setName] = useState("");
  const symbols = sel.symbols.slice(0, 4);
  const range = RANGES.includes(sel.range) ? sel.range : "1y";

  // A shared link (?symbols=A,B) replaces the remembered selection once, then the address is tidied.
  useEffect(() => {
    const q = params.get("symbols");
    if (!q) return;
    const syms = [...new Set(q.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))].slice(0, 4);
    const r = params.get("range");
    setSel((p) => ({ symbols: syms, range: r && RANGES.includes(r) ? r : p.range }));
    setParams({}, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = useQuery({
    queryKey: ["compare", symbols.join(","), range], queryFn: () => api.compare(symbols, range),
    enabled: symbols.length >= 2, retry: false,
  });
  const saved = useQuery({ queryKey: ["comparisons"], queryFn: api.comparisons });
  const save = useMutation({
    mutationFn: () => api.saveComparison(name.trim(), symbols, range),
    onSuccess: () => { setName(""); void qc.invalidateQueries({ queryKey: ["comparisons"] }); },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteComparison(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comparisons"] }),
  });

  const onSave = (e: FormEvent) => { e.preventDefault(); if (name.trim()) save.mutate(); };

  return (
    <>
      <h1 className="pagetitle">Compare stocks</h1>
      <p className="muted">Pick two to four stocks. Prices are rebased to 100 at the start of the range. Your selection is remembered when you leave this page.</p>

      <div className="chips">
        {symbols.map((s, i) => (
          <span key={s} className="chip"><span className="swatch" style={{ background: LINE_COLORS[i] }} />{s}
            <button type="button" className="chipx" aria-label={`Remove ${s}`} onClick={() => setSel({ symbols: symbols.filter((x) => x !== s), range })}><X size={14} aria-hidden="true" /></button></span>
        ))}
        {symbols.length > 0 && <button type="button" className="linkbtn" onClick={() => setSel({ symbols: [], range })}>Clear all</button>}
      </div>
      {symbols.length < 4 && (
        <SearchBox label="Add a stock to compare" placeholder="Add a stock" className="addsearch"
                   onSelect={(h) => { if (!symbols.includes(h.symbol)) setSel({ symbols: [...symbols, h.symbol], range }); }} />
      )}
      <div role="group" aria-label="Range" className="segmented spaced">
        {RANGES.map((r) => <button key={r} type="button" aria-pressed={r === range} onClick={() => setSel({ symbols, range: r })}>{r.toUpperCase()}</button>)}
      </div>

      {symbols.length < 2 && <p className="empty-note">Add {symbols.length === 0 ? "two stocks" : "one more stock"} to see the comparison.</p>}
      {data.isLoading && <Skeleton lines={6} height={26} />}
      {data.isError && <div className="notice" role="alert"><strong>We could not compare these.</strong> {(data.error as Error).message}</div>}
      {data.data && (
        <>
          <CompareChart series={data.data.series} symbols={data.data.metrics.map((m) => m.symbol)} />
          <div className="tablewrap">
            <table className="table">
              <thead><tr><th scope="col">Measure</th>{data.data.metrics.map((m) => <th key={m.symbol} scope="col" className="r">{m.name}<div className="muted small">{m.symbol}</div></th>)}</tr></thead>
              <tbody>
                {([
                  ["Price", "price", ""], ["Return over range", "return_pct", "%"], ["Volatility (annualised)", "volatility_pct", "%"],
                  ["Worst fall from a peak", "max_drawdown_pct", "%"], ["P/E (trailing)", "pe", ""], ["Price to book", "pb", ""],
                  ["Return on equity", "roe_pct", "%"], ["Dividend yield", "dividend_yield_pct", "%"], ["Market cap (crore)", "market_cap_cr", ""],
                ] as const).map(([label, key, suffix]) => (
                  <tr key={key}><th scope="row">{label}</th>{data.data.metrics.map((m) => <td key={m.symbol} className="num r">{fmtNum(m[key], suffix)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {symbols.length >= 2 && (
        <form className="savebar" onSubmit={onSave}>
          <label htmlFor="cmpname" className="sr-only">Name for this comparison</label>
          <input id="cmpname" value={name} maxLength={60} placeholder="Name this comparison to save it" onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="secondary" disabled={!name.trim() || save.isPending}><BookmarkPlus size={17} aria-hidden="true" /> Save</button>
          {save.isError && <span className="form-error" role="alert">{(save.error as Error).message}</span>}
        </form>
      )}

      <section aria-labelledby="sv">
        <h2 id="sv" className="sectiontitle">Saved comparisons</h2>
        {saved.isLoading && <Skeleton lines={2} />}
        {saved.data && saved.data.length === 0 && <p className="muted">Saved comparisons appear here, on every device you sign in from.</p>}
        <ul className="savedlist">
          {(saved.data ?? []).map((c) => (
            <li key={c.id}>
              <button type="button" className="savedopen" onClick={() => setSel({ symbols: c.symbols, range: c.range })}>
                <span className="strong">{c.name}</span>
                <span className="muted small">{c.symbols.join(" vs ")}, {c.range.toUpperCase()}</span>
              </button>
              <button type="button" className="iconbtn sm danger" aria-label={`Delete ${c.name}`} onClick={() => remove.mutate(c.id)}><Trash2 size={17} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
