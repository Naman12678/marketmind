import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, ExternalLink, FlaskConical, Star } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Skeleton } from "../components/Bits";
import { usePref } from "../lib/prefs";
import { EMPTY_COMPARE, type CompareSelection } from "./Compare";
import { PriceChart } from "../components/Charts";
import { api } from "../lib/api";
import { dirClass, fmtChange, fmtDate, fmtNum, fmtPrice, statusLabel } from "../lib/format";
import { useStartResearch, useTitle } from "../lib/hooks";

const RANGES = ["1m", "3m", "6m", "1y", "5y"] as const;
const STAT_ROWS: Array<[string, string, string]> = [
  ["market_cap_cr", "Market cap", " crore"], ["pe", "P/E (trailing)", ""], ["forward_pe", "P/E (forward)", ""],
  ["pb", "Price to book", ""], ["dividend_yield_pct", "Dividend yield", "%"], ["roe_pct", "Return on equity", "%"],
  ["profit_margin_pct", "Net margin", "%"], ["operating_margin_pct", "Operating margin", "%"],
  ["debt_to_equity", "Debt to equity", ""], ["beta", "Beta", ""], ["high_52w", "52-week high", ""], ["low_52w", "52-week low", ""],
];

export default function Stock() {
  const { symbol = "" } = useParams();
  const sym = symbol.toUpperCase();
  const [range, setRange] = useState<(typeof RANGES)[number]>("1y");
  const qc = useQueryClient();
  const start = useStartResearch();
  const navigate = useNavigate();
  const [cmp, setCmp] = usePref<CompareSelection>("compare", EMPTY_COMPARE);

  const stock = useQuery({ queryKey: ["stock", sym], queryFn: () => api.stock(sym), retry: false });
  const hist = useQuery({ queryKey: ["history", sym, range], queryFn: () => api.history(sym, range), retry: false });
  const news = useQuery({ queryKey: ["news", sym], queryFn: () => api.news(sym), retry: false });
  const watch = useQuery({ queryKey: ["watchlist"], queryFn: api.watchlist });
  const runs = useQuery({ queryKey: ["research"], queryFn: api.research });

  useTitle(stock.data?.name ?? sym);
  const watching = !!watch.data?.some((w) => w.symbol === sym);
  const toggle = useMutation({
    mutationFn: async () => {
      if (watching) await api.watchRemove(sym);
      else await api.watchAdd(sym, stock.data?.name ?? sym);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["watchlist"] }),
  });

  if (stock.isLoading) return <Skeleton lines={6} height={26} />;
  if (stock.isError || !stock.data) {
    return (
      <div className="notice" role="alert">
        <strong>We could not load {sym}.</strong> {(stock.error as Error | null)?.message}
        <div><button type="button" className="linkbtn" onClick={() => void stock.refetch()}>Try again</button> or <Link to="/">go back</Link>.</div>
      </div>
    );
  }
  const s = stock.data;
  const q = s.quote;
  const past = (runs.data ?? []).filter((r) => r.company?.includes(`(${sym})`));

  return (
    <>
      <header className="stock-head">
        <div>
          <h1 className="pagetitle">{s.name}</h1>
          <p className="muted">{sym}{s.sector ? `, ${s.sector}` : ""}{s.industry ? `, ${s.industry}` : ""}</p>
        </div>
        <div className="stock-price">
          <div className="num bigprice">{fmtPrice(q.price)} <span className="small muted">INR</span></div>
          <div className={`num chg ${dirClass(q.change)}`}>{fmtChange(q.change, q.change_pct)}</div>
        </div>
      </header>

      <div className="actionbar">
        <button type="button" className="primary" disabled={start.isPending} onClick={() => start.mutate(sym)}>
          <FlaskConical size={18} aria-hidden="true" /> {start.isPending ? "Starting…" : "Research this stock"}
        </button>
        <button type="button" className={`secondary star ${watching ? "on" : ""}`} disabled={toggle.isPending || watch.isLoading} onClick={() => toggle.mutate()} aria-pressed={watching}>
          <Star size={18} aria-hidden="true" fill={watching ? "currentColor" : "none"} /> {watching ? "On your watchlist" : "Add to watchlist"}
        </button>
        <button type="button" className="secondary" onClick={() => {
          setCmp((c) => ({ ...c, symbols: c.symbols.includes(sym) ? c.symbols : [...c.symbols, sym].slice(-4) }));
          navigate("/compare");
        }}><BarChart3 size={18} aria-hidden="true" /> {cmp.symbols.includes(sym) ? "In your comparison" : "Add to comparison"}</button>
        {start.isError && <span className="form-error" role="alert">{(start.error as Error).message}</span>}
      </div>

      <section aria-labelledby="pc">
        <div className="rowhead">
          <h2 id="pc" className="sectiontitle">Price</h2>
          <div role="group" aria-label="Chart range" className="segmented">
            {RANGES.map((r) => (
              <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)}>{r.toUpperCase()}</button>
            ))}
          </div>
        </div>
        {hist.isLoading && <p className="muted">Loading chart…</p>}
        {hist.isError && <p className="muted">The chart could not be loaded.</p>}
        {hist.data && <PriceChart data={hist.data} />}
      </section>

      <div className="two-col">
        <section aria-labelledby="ks">
          <h2 id="ks" className="sectiontitle">Key figures</h2>
          <dl className="stats">
            {STAT_ROWS.map(([key, label, suffix]) => (
              <div key={key}><dt>{label}</dt><dd className="num">{fmtNum(s.stats[key], suffix)}</dd></div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="ab">
          <h2 id="ab" className="sectiontitle">About</h2>
          <p className="about">{s.summary || "No company description is available."}</p>
          {s.website && /^https?:\/\//i.test(s.website) && <p><a href={s.website} target="_blank" rel="noopener noreferrer">Company website <ExternalLink size={14} aria-hidden="true" /></a></p>}
        </section>
      </div>

      {s.financials.length > 0 && (
        <section aria-labelledby="fin">
          <h2 id="fin" className="sectiontitle">Annual results <span className="muted small">(INR crore)</span></h2>
          <table className="table">
            <thead><tr><th scope="col">Year ended</th><th scope="col" className="r">Revenue</th><th scope="col" className="r">Operating income</th><th scope="col" className="r">Net income</th></tr></thead>
            <tbody>
              {s.financials.map((f) => (
                <tr key={f.year}><th scope="row">{fmtDate(f.year)}</th><td className="num r">{fmtNum(f.revenue)}</td><td className="num r">{fmtNum(f.operating_income)}</td><td className="num r">{fmtNum(f.net_income)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <div className="two-col">
        <section aria-labelledby="nw">
          <h2 id="nw" className="sectiontitle">News</h2>
          {news.isLoading && <p className="muted">Loading news…</p>}
          {news.data && news.data.length === 0 && <p className="muted">No recent headlines were found.</p>}
          <ul className="newslist">
            {(news.data ?? []).map((n) => (
              <li key={n.url}>
                <a href={n.url} target="_blank" rel="noopener noreferrer">{n.title}</a>
                <span className="muted small">{n.publisher}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="pr">
          <h2 id="pr" className="sectiontitle">Your research on {s.name}</h2>
          {past.length === 0 && <p className="muted">You have not researched this stock yet.</p>}
          <ul className="runlist">
            {past.map((r) => (
              <li key={r.id}><Link to={`/research/${r.id}`} className="strong">{fmtDate(r.created_at)}</Link><span className="muted small">{statusLabel(r.status)}</span></li>
            ))}
          </ul>
        </section>
      </div>
      <p className="fine">Prices come from Yahoo Finance and may be delayed. For information only, not investment advice.</p>
    </>
  );
}
