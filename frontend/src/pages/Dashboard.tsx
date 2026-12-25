import { useState } from "react";
import { ArrowRight, ExternalLink, FlaskConical, Newspaper, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { Skeleton } from "../components/Bits";
import WatchTable from "../components/WatchTable";
import { api } from "../lib/api";
import { dirClass, fmtChange, fmtDate, fmtPrice, statusLabel } from "../lib/format";
import { useStartResearch, useTitle } from "../lib/hooks";

type RecCategory = "all" | "momentum" | "news";
const REC_TABS: Array<[RecCategory, string]> = [
  ["all", "All"],
  ["momentum", "Trending"],
  ["news", "In the news"],
];

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function fmtSignedPct(v: number | null): string {
  if (v == null) return "–";
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(1)}%`;
}

export default function Dashboard() {
  useTitle("Dashboard");
  const { user } = useAuth();
  const [cat, setCat] = useState<RecCategory>("all");
  const indices = useQuery({ queryKey: ["indices"], queryFn: api.indices, refetchInterval: 60_000 });
  const recs = useQuery({
    queryKey: ["recommendations", cat],
    queryFn: () => api.recommendations(cat, 6),
    staleTime: 5 * 60_000,
  });
  const runs = useQuery({ queryKey: ["research"], queryFn: api.research });
  const start = useStartResearch();

  return (
    <>
      <h1 className="pagetitle">{greeting()}, {user?.name.split(" ")[0]}</h1>
      <p className="muted">Here is where the market and your research stand.</p>

      <section aria-labelledby="mk">
        <h2 id="mk" className="sectiontitle">Markets</h2>
        {indices.isLoading && <Skeleton lines={2} height={34} />}
        {indices.isError && <p className="muted">Index prices are unavailable right now.</p>}
        {indices.data && (
          <ul className="indices">
            {indices.data.map((q, i) => {
              const dir = dirClass(q.change);
              return (
                <li key={q.symbol} className={dir} style={{ animationDelay: `${i * 70}ms` }}>
                  <span className="idx-name">{q.name}</span>
                  <span className="num idx-price">{fmtPrice(q.price)}</span>
                  <span className={`num chg ${dir}`}>
                    {dir === "up" ? <TrendingUp size={15} aria-hidden="true" /> : dir === "down" ? <TrendingDown size={15} aria-hidden="true" /> : null}
                    {fmtChange(q.change, q.change_pct)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="recs" className="recs-section">
        <div className="rowhead">
          <div>
            <h2 id="recs" className="sectiontitle"><Sparkles size={18} className="rec-title-icon" aria-hidden="true" /> Top recommendations</h2>
            <p className="muted small rec-sub">Ranked by recent performance, trend signals, volume, and news activity. For discovery only, not investment advice.</p>
          </div>
          <div role="tablist" aria-label="Filter recommendations" className="segmented">
            {REC_TABS.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={cat === key} onClick={() => setCat(key)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {recs.isLoading && <Skeleton lines={3} height={96} />}
        {recs.isError && <p className="muted">Recommendations are unavailable right now.</p>}
        {recs.data && recs.data.length === 0 && <p className="empty-note">No stock signals are available right now.</p>}
        {recs.data && recs.data.length > 0 && (
          <ul className="recs">
            {recs.data.map((r, i) => {
              const dir = dirClass(r.change_pct);
              const d1 = dirClass(r.return_1m_pct);
              const d3 = dirClass(r.return_3m_pct);
              return (
                <li key={r.symbol} className="rec-card" style={{ animationDelay: `${i * 55}ms` }}>
                  <div className="rec-top">
                    <div>
                      <Link to={`/stock/${r.symbol}`} className="rec-name">{r.name}</Link>
                      <div className="rec-meta muted small">
                        <span className="num">{r.symbol.replace(/\.(NS|BO)$/, "")}</span>
                        <span>·</span>
                        <span>{r.sector}</span>
                      </div>
                    </div>
                    <span className="rec-score num" title="Trend & activity score (0–100)">{r.score}</span>
                  </div>

                  <div className="rec-price-row">
                    <span className="num rec-price">{fmtPrice(r.price)}</span>
                    <span className={`num chg small ${dir}`}>
                      {dir === "up" ? <TrendingUp size={14} aria-hidden="true" /> : dir === "down" ? <TrendingDown size={14} aria-hidden="true" /> : null}
                      {fmtSignedPct(r.change_pct)}
                    </span>
                  </div>

                  <dl className="rec-metrics num">
                    <div><dt>1M</dt><dd className={d1}>{fmtSignedPct(r.return_1m_pct)}</dd></div>
                    <div><dt>3M</dt><dd className={d3}>{fmtSignedPct(r.return_3m_pct)}</dd></div>
                    <div><dt>News</dt><dd>{r.news_count}</dd></div>
                  </dl>

                  {r.tags.length > 0 && (
                    <div className="rec-tags">
                      {r.tags.map((t) => (
                        <span key={t} className={`rec-tag${t === "In the news" ? " news" : ""}`}>{t}</span>
                      ))}
                    </div>
                  )}

                  {r.headline && (
                    <a href={r.headline.url} target="_blank" rel="noreferrer noopener" className="rec-news">
                      <Newspaper size={14} aria-hidden="true" />
                      <span>{r.headline.title}</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  )}

                  <div className="rec-actions">
                    <Link to={`/stock/${r.symbol}`} className="secondary sm">View stock</Link>
                    <button type="button" className="primary sm" disabled={start.isPending} onClick={() => start.mutate(r.name)}>
                      <FlaskConical size={14} aria-hidden="true" /> Research
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {start.isError && <p className="form-error" role="alert">{(start.error as Error).message}</p>}
      </section>

      <div className="two-col">
        <section aria-labelledby="wl">
          <div className="rowhead"><h2 id="wl" className="sectiontitle">Your watchlist</h2><Link to="/watchlist" className="more">Open <ArrowRight size={15} aria-hidden="true" /></Link></div>
          <WatchTable limit={6} />
        </section>

        <section aria-labelledby="rr">
          <div className="rowhead"><h2 id="rr" className="sectiontitle">Recent research</h2><Link to="/research" className="more">All <ArrowRight size={15} aria-hidden="true" /></Link></div>
          {runs.isLoading && <Skeleton lines={4} height={20} />}
          {runs.data && runs.data.length === 0 && <p className="empty-note">No research yet. <Link to="/research">Start your first one.</Link></p>}
          {runs.data && runs.data.length > 0 && (
            <ul className="runlist">
              {runs.data.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <Link to={`/research/${r.id}`} className="strong">{r.company ?? r.query}</Link>
                  <span className="muted small">{statusLabel(r.status)}, {fmtDate(r.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
