import re

from rank_bm25 import BM25Okapi

from .models import Evidence

_tok = re.compile(r"[a-z0-9]+")


def tokenize(text: str) -> list[str]:
    return _tok.findall(text.lower())


def chunk_text(text: str, size: int) -> list[str]:
    words, chunks, cur, n = text.split(), [], [], 0
    for w in words:
        cur.append(w)
        n += len(w) + 1
        if n >= size:
            chunks.append(" ".join(cur))
            cur, n = [], 0
    if cur:
        chunks.append(" ".join(cur))
    return chunks


class Index:
    """In-memory keyword index built fresh for each research run."""

    def __init__(self, chunk_chars: int = 900):
        self.chunk_chars = chunk_chars
        self.items: list[Evidence] = []
        self._bm25 = None

    def add(self, text: str, source: str, url: str) -> None:
        for c in chunk_text(text, self.chunk_chars):
            self.items.append(Evidence(id=f"E{len(self.items) + 1}", text=c, source=source, url=url))
        self._bm25 = None

    def search(self, query: str, k: int) -> list[Evidence]:
        if not self.items:
            return []
        if self._bm25 is None:
            self._bm25 = BM25Okapi([tokenize(i.text) for i in self.items])
        q = tokenize(query)
        scores = self._bm25.get_scores(q)
        overlap = [len(set(q) & set(tokenize(i.text))) for i in self.items]
        # BM25 scores can be 0 or negative on tiny corpora, so break ties by term overlap
        ranked = sorted(range(len(self.items)), key=lambda i: (scores[i], overlap[i]), reverse=True)
        return [self.items[i] for i in ranked[:k] if overlap[i] > 0]
