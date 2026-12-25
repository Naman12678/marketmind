import { ArrowDown, ArrowUp, FlaskConical, Trash2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, type WatchItem } from "../lib/api";
import { dirClass, fmtChange, fmtPrice } from "../lib/format";
import { useStartResearch } from "../lib/hooks";
import { usePref } from "../lib/prefs";
import { Skeleton } from "./Bits";

type SortKey = "name" | "price" | "change";
interface Sort { key: SortKey; dir: "asc" | "desc" }

function sorted(items: WatchItem[], s: Sort): WatchItem[] {
  const val = (w: WatchItem) => s.key === "name" ? w.name.toLowerCase() : s.key === "price" ? w.quote?.price ?? -Infinity : w.quote?.change_pct ?? -Infinity;
  return [...items].sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * (s.dir === "asc" ? 1 : -1));
}

export default function WatchTable({ limit, sortable = false }: { limit?: number; sortable?: boolean }) {
  const qc = useQueryClient();
  const [sort, setSort] = usePref<Sort>("watch_sort", { key: "name", dir: "asc" });
  const watch = useQuery({ queryKey: ["watchlist"], queryFn: api.watchlist, refetchInterval: 60_000 });
  const start = useStartResearch();
  const remove = useMutation({
    mutationFn: (symbol: string) => api.watchRemove(symbol),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["watchlist"] }),
  });

  if (watch.isLoading) return <Skeleton lines={4} height={22} />;
  if (watch.isError) return <p className="muted">Could not load your watchlist.</p>;
  if (!watch.data?.length) return <p className="empty-note">Nothing here yet. Find a stock with the search bar and press the star on its page.</p>;

  const rows = sorted(watch.data, sort).slice(0, limit);
  const head = (key: SortKey, label: string, cls = "") => {
    const on = sort.key === key;
    return (
      <th scope="col" className={cls} aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        {sortable ? (
          <button type="button" className="sortbtn" onClick={() => setSort({ key, dir: on && sort.dir === "asc" ? "desc" : "asc" })}>
            {label}{on && (sort.dir === "asc" ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />)}
          </button>
        ) : label}
      </th>
    );
  };

  return (
    <>
      <table className="table">
        <thead><tr>{head("name", "Stock")}{head("price", "Price", "r")}{head("change", "Change", "r")}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {rows.map((w) => (
            <tr key={w.symbol}>
              <td><Link to={`/stock/${w.symbol}`} className="strong">{w.name}</Link><div className="muted small">{w.symbol}</div></td>
              <td className="num r">{fmtPrice(w.quote?.price)}</td>
              <td className={`num r chg ${dirClass(w.quote?.change)}`}>{fmtChange(w.quote?.change ?? null, w.quote?.change_pct ?? null)}</td>
              <td className="r actions">
                <button type="button" className="iconbtn sm" disabled={start.isPending} onClick={() => start.mutate(w.symbol)}
                        aria-label={`Research ${w.name}`} title="Research"><FlaskConical size={17} aria-hidden="true" /></button>
                <button type="button" className="iconbtn sm danger" onClick={() => remove.mutate(w.symbol)}
                        aria-label={`Remove ${w.name} from watchlist`} title="Remove"><Trash2 size={17} aria-hidden="true" /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {start.isError && <p className="form-error" role="alert">{(start.error as Error).message}</p>}
    </>
  );
}
