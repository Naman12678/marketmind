"""Find a company's offer document without help: search, follow filing pages, check the PDF itself."""
import re
from urllib.parse import unquote, urljoin

RANK = {"RHP": 3, "Prospectus": 2, "DRHP": 1}
PDF_LINK = re.compile(r"""(?:href|src)=["'](?:[^"']*?[?&]file=)?([^"']+?\.pdf)""", re.I)


def words(name: str) -> list[str]:
    return [w for w in re.findall(r"[a-z0-9]+", name.lower()) if w not in ("limited", "ltd", "ipo", "private", "pvt", "the")]


def classify(company: str, pages: list[str]) -> str | None:
    """Return the document type only if the cover pages name the company."""
    head = " ".join(" ".join(pages[:5]).lower().split())
    wanted = words(company)
    if not wanted or not all(w in head for w in wanted):
        return None
    cover = " ".join(" ".join(pages[:2]).lower().split())[:2500]
    if any(w in cover for w in ("addendum", "corrigendum", "abridged prospectus")):
        return None
    if "draft red herring" in cover:
        return "DRHP"
    if "red herring prospectus" in cover:
        return "RHP"
    return "Prospectus" if "prospectus" in cover else None


def candidates(company: str, searcher, fetcher, official) -> list[str]:
    urls = []
    for q in ("red herring prospectus pdf SEBI NSE BSE", "RHP DRHP download pdf"):
        try:
            hits = searcher.search(f"{company} {q}", 8)
        except Exception:
            continue
        for h in hits:
            url = h["url"]
            if url.lower().split("?")[0].endswith(".pdf"):
                urls.append(url)
            elif official(url):  # filing pages link or embed the actual PDF
                try:
                    body, _, final = fetcher._get(url)
                    urls += [urljoin(final, unquote(m)) for m in PDF_LINK.findall(body.decode("utf-8", "ignore"))[:3]]
                except Exception:
                    continue
    urls = [u for u in dict.fromkeys(urls) if u.startswith("https://")]
    return sorted(urls, key=lambda u: not official(u))[:8]


def find(company: str, urls: list[str], read, official) -> dict | None:
    best = None
    for url in urls:
        try:
            pages = read(url)
        except Exception:
            continue
        kind = classify(company, pages)
        if not kind:
            continue
        score = (official(url), RANK[kind])
        if not best or score > best["score"]:
            best = {"url": url, "type": kind, "official": official(url), "pages": pages, "score": score}
        if official(url) and kind != "DRHP":
            break
    return best
