"""Cheap deterministic checks on claims: citations exist, numbers appear in cited evidence."""
import re

NUM = re.compile(r"\d[\d,]*\.?\d*")


def _floats(s: str) -> list[float]:
    out = []
    for m in NUM.findall(s):
        m = m.replace(",", "").rstrip(".")
        try:
            out.append(float(m))
        except ValueError:
            pass
    return out


def _claim_numbers(s: str) -> list[float]:
    return [n for n in _floats(s) if not (n == int(n) and n < 10)]


def _matches(n: float, pool: list[float]) -> bool:
    return any(abs(n - f) <= max(0.06, 0.015 * abs(f)) for f in pool)


def verify_claim(claim: dict, evidence_by_id: dict, allowed_ids: set) -> str:
    cites = claim.get("cite") or []
    if not cites:
        return "no_citation"
    if any(c not in allowed_ids or c not in evidence_by_id for c in cites):
        return "bad_citation"
    pool = _floats(" ".join(evidence_by_id[c].text for c in cites))
    if any(not _matches(n, pool) for n in _claim_numbers(claim["text"])):
        return "number_not_found"
    return "ok"
