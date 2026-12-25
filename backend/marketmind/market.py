"""Market data via Yahoo Finance (yfinance). Personal-use prototype source."""
import math
import re
from datetime import date

from .models import Company, Evidence


def _clean(x):
    if x is None:
        return None
    try:
        if isinstance(x, float) and math.isnan(x):
            return None
    except TypeError:
        pass
    return x


def _fmt_money(v):
    v = _clean(v)
    if v is None:
        return None
    # Indian convention: crore = 10 million
    return f"{v / 1e7:,.2f} crore"


def _pct(v):
    return None if v is None else f"{v * 100:.2f}%"


class YahooMarket:
    def resolve(self, query: str) -> Company:
        import yfinance as yf

        q = query.strip()
        if not q:
            raise ValueError("empty query")
        if re.fullmatch(r"[A-Za-z0-9&\-\.]{1,20}", q):
            sym = q.upper()
            candidates = [sym] if sym.endswith((".NS", ".BO")) else [sym + ".NS", sym + ".BO"]
            for c in candidates:
                try:
                    if not yf.Ticker(c).history(period="5d").empty:
                        return self._company(c)
                except Exception:
                    continue
        try:
            quotes = yf.Search(q, max_results=10).quotes
        except Exception as exc:
            raise ValueError(f"could not look up '{q}': {exc}") from exc
        for item in quotes:
            sym = item.get("symbol", "")
            if sym.endswith((".NS", ".BO")):
                return self._company(sym)
        raise ValueError(f"no NSE/BSE listing found for '{q}'")

    def _company(self, symbol: str) -> Company:
        import yfinance as yf

        try:
            info = yf.Ticker(symbol).info or {}
        except Exception:
            info = {}
        return Company(
            symbol=symbol,
            name=info.get("longName") or info.get("shortName") or symbol,
            sector=info.get("sector", "") or "",
            industry=info.get("industry", "") or "",
            website=info.get("website", "") or "",
        )

    def facts(self, company: Company) -> list[Evidence]:
        import yfinance as yf

        t = yf.Ticker(company.symbol)
        info = t.info or {}
        today = date.today().isoformat()
        source = f"Yahoo Finance via yfinance, retrieved {today}"
        rows: list[tuple[str, str | None]] = []

        rows.append(("Last price", f"{info['currentPrice']:.2f} {info.get('currency', 'INR')}"
                     if info.get("currentPrice") else None))
        rows.append(("Market cap", _fmt_money(info.get("marketCap"))))
        rows.append(("Trailing P/E", _num(info.get("trailingPE"))))
        rows.append(("Forward P/E", _num(info.get("forwardPE"))))
        rows.append(("Price/Book", _num(info.get("priceToBook"))))
        rows.append(("Dividend yield", _num(info.get("dividendYield"), suffix="%")))
        rows.append(("Return on equity", _pct(_clean(info.get("returnOnEquity")))))
        rows.append(("Debt/Equity (Yahoo)", _num(info.get("debtToEquity"))))
        rows.append(("52-week high", _num(info.get("fiftyTwoWeekHigh"))))
        rows.append(("52-week low", _num(info.get("fiftyTwoWeekLow"))))

        try:
            rows.extend(_price_stats(t.history(period="1y")))
        except Exception:
            pass
        try:
            rows.extend(_statement_stats(t.income_stmt))
        except Exception:
            pass

        out = []
        for label, value in rows:
            if value is not None:
                out.append(Evidence(id=f"M{len(out) + 1}", text=f"{label}: {value}", source=source))
        return out


def _num(v, suffix=""):
    v = _clean(v)
    return None if v is None else f"{float(v):.2f}{suffix}"


def _price_stats(hist):
    rows = []
    if hist is None or hist.empty:
        return rows
    close = hist["Close"].dropna()
    if len(close) < 30:
        return rows
    rows.append(("1-year price return", f"{(close.iloc[-1] / close.iloc[0] - 1) * 100:.2f}%"))
    daily = close.pct_change().dropna()
    rows.append(("Annualised volatility (1y)", f"{daily.std() * math.sqrt(252) * 100:.2f}%"))
    drawdown = (close / close.cummax() - 1).min()
    rows.append(("Maximum drawdown (1y)", f"{drawdown * 100:.2f}%"))
    if len(close) >= 50:
        rows.append(("Price vs 50-day average", f"{(close.iloc[-1] / close.tail(50).mean() - 1) * 100:.2f}%"))
    if len(close) >= 200:
        rows.append(("Price vs 200-day average", f"{(close.iloc[-1] / close.tail(200).mean() - 1) * 100:.2f}%"))
    return rows


def _statement_stats(stmt):
    rows = []
    if stmt is None or stmt.empty:
        return rows
    stmt = stmt.sort_index(axis=1, ascending=False)  # newest year first

    def series(label):
        if label in stmt.index:
            vals = [(c, _clean(v)) for c, v in stmt.loc[label].items()]
            return [(c, v) for c, v in vals if v is not None]
        return []

    rev, ni, op = series("Total Revenue"), series("Net Income"), series("Operating Income")
    for label, s in (("Revenue", rev), ("Net income", ni), ("Operating income", op)):
        for col, v in s[:3]:
            rows.append((f"{label}, year ended {col.date()}", _fmt_money(v)))
    if len(rev) >= 2 and rev[1][1]:
        rows.append(("Revenue growth, latest year", f"{(rev[0][1] / rev[1][1] - 1) * 100:.2f}%"))
    if rev and ni and rev[0][1]:
        rows.append(("Net margin, latest year", f"{ni[0][1] / rev[0][1] * 100:.2f}%"))
    if rev and op and rev[0][1]:
        rows.append(("Operating margin, latest year", f"{op[0][1] / rev[0][1] * 100:.2f}%"))
    return rows
