"""Quotes, charts, stock profiles and news for the web app (Yahoo Finance via yfinance)."""
import math
import threading
import time
from concurrent.futures import ThreadPoolExecutor

INDICES = [("^NSEI", "NIFTY 50"), ("^BSESN", "SENSEX"), ("^NSEBANK", "NIFTY BANK"), ("^CNXIT", "NIFTY IT")]
RANGES = {"1m": ("1mo", "1d"), "3m": ("3mo", "1d"), "6m": ("6mo", "1d"), "1y": ("1y", "1d"), "5y": ("5y", "1wk")}
TOP_UNIVERSE = [
    ("RELIANCE.NS", "Reliance Industries", "Energy"),
    ("TCS.NS", "Tata Consultancy Services", "IT"),
    ("HDFCBANK.NS", "HDFC Bank", "Banking"),
    ("INFY.NS", "Infosys", "IT"),
    ("ICICIBANK.NS", "ICICI Bank", "Banking"),
    ("BHARTIARTL.NS", "Bharti Airtel", "Telecom"),
    ("SBIN.NS", "State Bank of India", "Banking"),
    ("LT.NS", "Larsen & Toubro", "Infrastructure"),
    ("ITC.NS", "ITC", "FMCG"),
    ("HINDUNILVR.NS", "Hindustan Unilever", "FMCG"),
    ("KOTAKBANK.NS", "Kotak Mahindra Bank", "Banking"),
    ("AXISBANK.NS", "Axis Bank", "Banking"),
    ("TATAMOTORS.NS", "Tata Motors", "Auto"),
    ("MARUTI.NS", "Maruti Suzuki", "Auto"),
    ("SUNPHARMA.NS", "Sun Pharma", "Pharma"),
    ("BAJFINANCE.NS", "Bajaj Finance", "Finance"),
    ("WIPRO.NS", "Wipro", "IT"),
    ("NTPC.NS", "NTPC", "Power"),
    ("TATASTEEL.NS", "Tata Steel", "Metals"),
    ("HCLTECH.NS", "HCL Technologies", "IT"),
]


class MarketDataError(Exception):
    pass


def _f(x, nd=4):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) or math.isinf(v) else round(v, nd)


def _crore(x):
    v = _f(x, 2)
    return None if v is None else round(v / 1e7, 2)


def _pct(x):
    v = _f(x, 6)
    return None if v is None else round(v * 100, 2)


class MarketData:
    def __init__(self):
        self._cache: dict = {}
        self._lock = threading.Lock()

    def _cached(self, key, ttl, fn):
        with self._lock:
            hit = self._cache.get(key)
            if hit and hit[0] > time.time():
                return hit[1]
        value = fn()
        with self._lock:
            if len(self._cache) > 2000:
                self._cache.clear()
            self._cache[key] = (time.time() + ttl, value)
        return value

    # ---- quotes ----------------------------------------------------------------
    def quote(self, symbol: str, name: str | None = None) -> dict:
        def load():
            import yfinance as yf
            try:
                close = yf.Ticker(symbol).history(period="5d")["Close"].dropna()
            except Exception:
                close = []
            out = {"symbol": symbol, "name": name or symbol, "currency": "INR",
                   "price": None, "change": None, "change_pct": None}
            if len(close):
                price = float(close.iloc[-1])
                out["price"] = _f(price, 2)
                if len(close) > 1:
                    prev = float(close.iloc[-2])
                    out["change"] = _f(price - prev, 2)
                    out["change_pct"] = _f((price / prev - 1) * 100, 2) if prev else None
            return out
        return self._cached(("q", symbol), 60, load)

    def quotes(self, items: list[tuple[str, str | None]]) -> list[dict]:
        if not items:
            return []
        with ThreadPoolExecutor(max_workers=6) as pool:
            return list(pool.map(lambda it: self.quote(it[0], it[1]), items))

    def indices(self) -> list[dict]:
        return self.quotes([(s, n) for s, n in INDICES])

    # ---- search ----------------------------------------------------------------------
    def search(self, q: str) -> list[dict]:
        def load():
            import yfinance as yf
            try:
                quotes = yf.Search(q, max_results=12).quotes
            except Exception as exc:
                raise MarketDataError(str(exc)) from exc
            out, seen = [], set()
            for item in quotes:
                sym = item.get("symbol", "")
                if not sym.endswith((".NS", ".BO")) or sym in seen:
                    continue
                seen.add(sym)
                out.append({"symbol": sym, "name": item.get("longname") or item.get("shortname") or sym,
                            "exchange": "NSE" if sym.endswith(".NS") else "BSE"})
            return out[:8]
        return self._cached(("s", q.lower()), 600, load)

    # ---- stock detail --------------------------------------------------------------------
    def stock(self, symbol: str) -> dict:
        def load():
            import yfinance as yf
            t = yf.Ticker(symbol)
            try:
                info = t.info or {}
            except Exception as exc:
                raise MarketDataError(str(exc)) from exc
            if not info or not (info.get("longName") or info.get("shortName")):
                raise MarketDataError("No data found for this symbol.")
            name = info.get("longName") or info.get("shortName")
            fin = []
            try:
                stmt = t.income_stmt.sort_index(axis=1, ascending=False)

                def row(label, col):
                    return _crore(stmt.loc[label, col]) if label in stmt.index else None
                for col in list(stmt.columns)[:4]:
                    fin.append({"year": str(col.date()), "revenue": row("Total Revenue", col),
                                "operating_income": row("Operating Income", col),
                                "net_income": row("Net Income", col)})
            except Exception:
                fin = []
            summary = (info.get("longBusinessSummary") or "")[:700]
            return {
                "symbol": symbol, "name": name, "sector": info.get("sector") or "",
                "industry": info.get("industry") or "", "website": info.get("website") or "",
                "summary": summary, "employees": info.get("fullTimeEmployees"),
                "stats": {
                    "market_cap_cr": _crore(info.get("marketCap")), "pe": _f(info.get("trailingPE"), 2),
                    "forward_pe": _f(info.get("forwardPE"), 2), "pb": _f(info.get("priceToBook"), 2),
                    "dividend_yield_pct": _f(info.get("dividendYield"), 2), "roe_pct": _pct(info.get("returnOnEquity")),
                    "debt_to_equity": _f(info.get("debtToEquity"), 2), "beta": _f(info.get("beta"), 2),
                    "profit_margin_pct": _pct(info.get("profitMargins")),
                    "operating_margin_pct": _pct(info.get("operatingMargins")),
                    "high_52w": _f(info.get("fiftyTwoWeekHigh"), 2), "low_52w": _f(info.get("fiftyTwoWeekLow"), 2),
                    "volume": _f(info.get("volume"), 0), "avg_volume": _f(info.get("averageVolume"), 0),
                },
                "financials": fin,
            }
        return self._cached(("st", symbol), 600, load)

    def history(self, symbol: str, rng: str) -> list[dict]:
        if rng not in RANGES:
            raise MarketDataError("Unknown range.")

        def load():
            import yfinance as yf
            period, interval = RANGES[rng]
            try:
                df = yf.Ticker(symbol).history(period=period, interval=interval)
            except Exception as exc:
                raise MarketDataError(str(exc)) from exc
            return [{"t": idx.strftime("%Y-%m-%d"), "c": _f(r["Close"], 2), "v": int(r["Volume"] or 0)}
                    for idx, r in df.dropna(subset=["Close"]).iterrows()]
        return self._cached(("h", symbol, rng), 300, load)

    def news(self, symbol: str) -> list[dict]:
        def load():
            import yfinance as yf
            try:
                raw = yf.Ticker(symbol).news or []
            except Exception:
                return []
            out = []
            for item in raw[:12]:
                c = item.get("content") or item
                title = c.get("title")
                url = (c.get("canonicalUrl") or {}).get("url") or c.get("link") or ""
                if not title or not url.startswith(("http://", "https://")):
                    continue
                out.append({
                    "title": title,
                    "publisher": (c.get("provider") or {}).get("displayName") or c.get("publisher") or "",
                    "url": url,
                    "published": c.get("pubDate") or c.get("providerPublishTime"),
                })
            return out
        return self._cached(("n", symbol), 600, load)

    def compare(self, symbols: list[str], rng: str) -> dict:
        import pandas as pd
        frames, metrics = {}, []
        for sym in symbols:
            hist = self.history(sym, rng)
            if not hist:
                continue
            frames[sym] = pd.Series({h["t"]: h["c"] for h in hist}, dtype=float)
        if not frames:
            raise MarketDataError("No price history was found for these symbols.")
        df = pd.concat(frames, axis=1).sort_index().ffill().dropna()
        series = []
        base = df.iloc[0]
        for date, row in df.iterrows():
            series.append({"date": date, **{s: _f(row[s] / base[s] * 100, 2) for s in df.columns}})
        for sym in df.columns:
            col = df[sym]
            daily = col.pct_change().dropna()
            try:
                st = self.stock(sym)
            except MarketDataError:
                st = {"name": sym, "stats": {}}
            s = st["stats"]
            metrics.append({
                "symbol": sym, "name": st["name"], "price": _f(col.iloc[-1], 2),
                "return_pct": _f((col.iloc[-1] / col.iloc[0] - 1) * 100, 2),
                "volatility_pct": _f(daily.std() * math.sqrt(252) * 100, 2) if len(daily) > 2 else None,
                "max_drawdown_pct": _f((col / col.cummax() - 1).min() * 100, 2),
                "pe": s.get("pe"), "pb": s.get("pb"), "market_cap_cr": s.get("market_cap_cr"),
                "dividend_yield_pct": s.get("dividend_yield_pct"), "roe_pct": s.get("roe_pct"),
            })
        return {"series": series, "metrics": metrics}

    # ---- top recommendations (momentum + trend + news signals) --------------------
    def _score_candidate(self, item: tuple[str, str, str]) -> dict | None:
        sym, name, sector = item
        try:
            hist = self.history(sym, "3m")
        except MarketDataError:
            return None
        closes = [h["c"] for h in hist if h.get("c") is not None]
        vols = [h["v"] for h in hist if h.get("v")]
        if len(closes) < 5:
            return None

        price = closes[-1]
        prev = closes[-2]
        chg_pct = _f((price / prev - 1) * 100, 2) if prev else None
        ref_1m = closes[-22] if len(closes) >= 22 else closes[0]
        ret_1m = _f((price / ref_1m - 1) * 100, 2) if ref_1m else None
        ret_3m = _f((price / closes[0] - 1) * 100, 2) if closes[0] else None

        sma_window = closes[-20:] if len(closes) >= 20 else closes
        sma20 = sum(sma_window) / len(sma_window)
        above_sma20 = price >= sma20

        vol_ratio = None
        if len(vols) >= 6:
            avg_vol = sum(vols[-21:-1] if len(vols) >= 21 else vols[:-1]) / max(1, len(vols[-21:-1] if len(vols) >= 21 else vols[:-1]))
            if avg_vol > 0:
                vol_ratio = _f(vols[-1] / avg_vol, 2)

        news_items = self.news(sym)
        news_count = len(news_items)
        headline = news_items[0] if news_items else None

        # Transparent 0–100 trend + activity score
        score = 35.0
        if ret_1m is not None:
            score += max(-15.0, min(22.0, ret_1m * 1.4))
        if ret_3m is not None:
            score += max(-10.0, min(18.0, ret_3m * 0.7))
        if chg_pct is not None:
            score += max(-8.0, min(12.0, chg_pct * 2.5))
        if above_sma20:
            score += 8.0
        if vol_ratio is not None and vol_ratio >= 1.2:
            score += min(8.0, (vol_ratio - 1.0) * 8.0)
        score += min(10.0, news_count * 1.6)
        score_int = int(max(0, min(100, round(score))))

        tags: list[str] = []
        parts: list[str] = []
        if chg_pct is not None and chg_pct >= 1.5:
            tags.append("Strong mover")
            parts.append(f"up {chg_pct:.1f}% today")
        if ret_1m is not None and ret_1m >= 5:
            tags.append("1M uptrend")
            parts.append(f"up {ret_1m:.1f}% over 1M")
        if ret_3m is not None and ret_3m >= 10:
            tags.append("3M leader")
            parts.append(f"+{ret_3m:.1f}% in 3M")
        if above_sma20:
            tags.append("Above 20D avg")
            if not parts:
                parts.append("trading above its 20-day average")
        if vol_ratio is not None and vol_ratio >= 1.4:
            tags.append("High volume")
            parts.append(f"{vol_ratio:.1f}x typical volume")
        if news_count >= 3:
            tags.append("In the news")
            parts.append(f"{news_count} recent news stories")
        if not parts:
            parts.append("tracked among liquid NSE leaders")

        return {
            "symbol": sym,
            "name": name,
            "sector": sector,
            "price": _f(price, 2),
            "change_pct": chg_pct,
            "return_1m_pct": ret_1m,
            "return_3m_pct": ret_3m,
            "above_sma20": above_sma20,
            "volume_ratio": vol_ratio,
            "news_count": news_count,
            "headline": headline,
            "score": score_int,
            "tags": tags[:3],
            "reason": "; ".join(parts).capitalize() + ".",
        }

    def recommendations(self, limit: int = 6, category: str = "all") -> list[dict]:
        def load_all():
            with ThreadPoolExecutor(max_workers=6) as pool:
                rows = [r for r in pool.map(self._score_candidate, TOP_UNIVERSE) if r is not None]
            return rows

        rows = self._cached(("recs",), 600, load_all)
        if category == "momentum":
            ranked = sorted(
                rows,
                key=lambda r: (
                    (r["return_1m_pct"] or -999) * 1.2
                    + (r["return_3m_pct"] or -999) * 0.5
                    + (r["change_pct"] or -999) * 1.5
                    + (8 if r["above_sma20"] else 0)
                ),
                reverse=True,
            )
        elif category == "news":
            ranked = sorted(
                rows,
                key=lambda r: (r["news_count"], r["score"]),
                reverse=True,
            )
        else:
            ranked = sorted(rows, key=lambda r: r["score"], reverse=True)
        return ranked[:limit]
