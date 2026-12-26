type Props = {
  context: {
    financials: { unit?: string; periods?: Record<string, string | number>[] };
    metrics: Record<string, number>;
    market: { analysts?: { broker: string; rating: string; reason: string; url: string }[]; gmp: { value: number; percent?: number; expected_price?: number; url: string; observed_at: string } | null; gmp_history: { value: number; observed_at: string }[]; issue: Record<string, string | null> };
  };
  score?: { total: number | null; coverage_pct: number; parts: Record<string, { score: number }> };
};

const label = (k: string) => k.replaceAll("_", " ").replace(" pct", " %");

export default function IpoPanel({ context: { financials, metrics, market }, score }: Props) {
  const g = market.gmp;
  return (
    <>
      <div className="ipogrid">
        {score && <div className="ipocard"><h3>MIIS {score.total ?? "not scored"}</h3>
          <p className="muted small">Partial score: {score.coverage_pct}% of the weighting had data.</p>
          {Object.entries(score.parts).map(([k, p]) => <p key={k}>{k}: <b>{p.score}</b></p>)}</div>}
        <div className="ipocard"><h3>Market sentiment</h3>
          {g ? <>
            <p>GMP <b>₹{g.value}</b>{g.percent != null && ` (${g.percent}%)`} <a href={g.url} target="_blank" rel="noreferrer">source</a></p>
            {g.expected_price != null && <p>Indicated listing price ₹{g.expected_price}</p>}
            <p className="muted small">Unofficial, seen {new Date(g.observed_at).toLocaleString()}</p>
            {market.gmp_history.length > 1 && <p className="small">Observed: {[...market.gmp_history].reverse().map((h) => `₹${h.value}`).join(" → ")}</p>}
          </> : <p className="muted">GMP unavailable</p>}
          <p>Subscription: {market.issue.subscribed ? `${market.issue.subscribed}×` : "unavailable"}</p></div>
        {market.analysts && market.analysts.length > 0 && <div className="ipocard"><h3>Brokerage views</h3>
          {market.analysts.map((a) => <p key={a.broker}><a href={a.url} target="_blank" rel="noreferrer">{a.broker}</a>: <b>{a.rating}</b><br /><span className="small">{a.reason}</span></p>)}</div>}
        {Object.keys(metrics).length > 0 && <div className="ipocard"><h3>Ratios</h3>
          <dl>{Object.entries(metrics).map(([k, v]) => <div key={k}><dt>{label(k)}</dt><dd>{v}</dd></div>)}</dl></div>}
      </div>
      {financials.periods?.map((p) => <p key={String(p.period)} className="ipocard small">
        {Object.entries(p).map(([k, v]) => `${label(k)}: ${v}`).join(" · ")} ({financials.unit})</p>)}
    </>
  );
}
