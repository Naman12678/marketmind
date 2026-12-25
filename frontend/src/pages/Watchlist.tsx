import WatchTable from "../components/WatchTable";
import { useTitle } from "../lib/hooks";

export default function Watchlist() {
  useTitle("Watchlist");
  return (
    <>
      <h1 className="pagetitle">Watchlist</h1>
      <p className="muted">Prices refresh every minute. Click a column heading to sort; your sort order is remembered.</p>
      <WatchTable sortable />
    </>
  );
}
