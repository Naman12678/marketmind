"""Web search and safe page fetching. Everything fetched is untrusted text."""
import io
import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urljoin, urlparse

import httpx


@dataclass
class Doc:
    url: str
    title: str
    text: str


class TavilySearch:
    URL = "https://api.tavily.com/search"

    def __init__(self, api_key: str):
        self.api_key = api_key

    def search(self, query: str, max_results: int = 3) -> list[dict]:
        resp = httpx.post(
            self.URL,
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={"query": query, "max_results": max_results, "search_depth": "basic"},
            timeout=30,
        )
        resp.raise_for_status()
        return [
            {"title": r.get("title", ""), "url": r.get("url", ""), "content": r.get("content", "")}
            for r in resp.json().get("results", [])
        ]


def _is_public_host(host: str) -> bool:
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False
    return True


class Fetcher:
    MAX_BYTES = 8_000_000

    def __init__(self, char_limit: int = 30000, timeout: float = 20):
        self.char_limit = char_limit
        self.timeout = timeout

    def fetch(self, url: str) -> Doc | None:
        try:
            body, ctype, final = self._get(url)
        except Exception:
            return None
        text = ""
        try:
            if "pdf" in ctype or final.lower().split("?")[0].endswith(".pdf"):
                text = _pdf_text(body, self.char_limit)
            else:
                import trafilatura

                text = trafilatura.extract(body.decode("utf-8", errors="ignore")) or ""
        except Exception:
            return None
        text = text.strip()[: self.char_limit]
        return Doc(url=final, title=urlparse(final).netloc, text=text) if text else None

    def _get(self, url: str):
        for _ in range(4):  # follow a few redirects, re-checking each hop
            p = urlparse(url)
            if p.scheme not in ("http", "https") or not p.hostname or not _is_public_host(p.hostname):
                raise ValueError("blocked url")
            with httpx.stream("GET", url, timeout=self.timeout, follow_redirects=False,
                              headers={"User-Agent": "MarketMindResearchBot/0.1"}) as r:
                if r.is_redirect:
                    url = urljoin(url, r.headers.get("location", ""))
                    continue
                r.raise_for_status()
                chunks, size = [], 0
                for part in r.iter_bytes():
                    size += len(part)
                    if size > self.MAX_BYTES:
                        break
                    chunks.append(part)
                return b"".join(chunks), r.headers.get("content-type", "").lower(), url
        raise ValueError("too many redirects")


def _pdf_text(data: bytes, limit: int) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    parts, total = [], 0
    for page in reader.pages[:60]:
        t = page.extract_text() or ""
        parts.append(t)
        total += len(t)
        if total >= limit:
            break
    return "\n".join(parts)
