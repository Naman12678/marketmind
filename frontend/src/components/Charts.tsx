import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Bar } from "../lib/api";

const tick = { fill: "var(--muted)", fontSize: 12 };
const fmtTick = (t: string) => new Date(t).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });

export function PriceChart({ data }: { data: Bar[] }) {
  if (!data.length) return <p className="muted">No price history is available for this range.</p>;
  return (
    <div className="chart" role="img" aria-label="Closing price over the selected range">
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "var(--accent)", stopOpacity: 0.28 }} />
              <stop offset="100%" style={{ stopColor: "var(--accent)", stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} style={{ stroke: "var(--rule)" }} />
          <XAxis dataKey="t" tickFormatter={fmtTick} tick={tick} minTickGap={48} axisLine={false} tickLine={false} />
          <YAxis domain={["auto", "auto"]} tick={tick} width={58} axisLine={false} tickLine={false}
                 tickFormatter={(v: number) => v.toLocaleString("en-IN")} />
          <Tooltip
            contentStyle={{ background: "var(--card)", border: "1px solid var(--rule)", borderRadius: 8, color: "var(--ink)" }}
            formatter={(v: number) => [v.toLocaleString("en-IN", { minimumFractionDigits: 2 }), "Close"]}
            labelFormatter={(t: string) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} />
          <Area type="monotone" dataKey="c" strokeWidth={2} fill="url(#fill)" style={{ stroke: "var(--accent)" }} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export const LINE_COLORS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)"];

export function CompareChart({ series, symbols }: { series: Array<Record<string, number | string | null>>; symbols: string[] }) {
  return (
    <div className="chart" role="img" aria-label="Price performance rebased to 100">
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} style={{ stroke: "var(--rule)" }} />
          <XAxis dataKey="date" tickFormatter={fmtTick} tick={tick} minTickGap={48} axisLine={false} tickLine={false} />
          <YAxis domain={["auto", "auto"]} tick={tick} width={48} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--rule)", borderRadius: 8, color: "var(--ink)" }} />
          {symbols.map((s, i) => (
            <Line key={s} type="monotone" dataKey={s} dot={false} strokeWidth={2} style={{ stroke: LINE_COLORS[i % 4] }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <ul className="legend">
        {symbols.map((s, i) => (<li key={s}><span className="swatch" style={{ background: LINE_COLORS[i % 4] }} />{s}</li>))}
      </ul>
    </div>
  );
}
