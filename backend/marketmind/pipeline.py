import re
import time
from urllib.parse import urlparse

from . import agents as ag
from .verdict import verdict
from .config import Settings
from .index import Index
from .models import Company
from .verify import verify_claim


class Cancelled(Exception):
    pass


def _domain(url: str) -> str:
    return (urlparse(url).hostname or "").removeprefix("www.")


class Pipeline:
    def __init__(self, llm, market, searcher, fetcher, store, settings: Settings):
        self.llm, self.market, self.searcher = llm, market, searcher
        self.fetcher, self.store, self.s = fetcher, store, settings

    # ---- plumbing ------------------------------------------------------------
    def emit(self, run_id: str, type_: str, **data) -> None:
        self.store.add_event(run_id, type_, data)

    def _check(self, run_id: str) -> None:
        if self.store.cancel_requested(run_id):
            raise Cancelled()

    def _stage(self, run_id: str, stage: str) -> None:
        self._check(run_id)
        self.store.update(run_id, status=stage)
        self.emit(run_id, "stage", stage=stage)

    def run(self, run_id: str, query: str) -> None:
        # Terminal events are written BEFORE the status changes so a streaming client
        # that sees the final status has already been offered every event.
        try:
            self._run(run_id, query)
        except Cancelled:
            self.emit(run_id, "cancelled")
            self.store.update(run_id, status="cancelled")
        except Exception as exc:
            msg = f"{type(exc).__name__}: {exc}"
            self.emit(run_id, "failed", error=msg)
            self.store.update(run_id, status="failed", error=msg)

    # ---- the research run ---------------------------------------------------------
    def _run(self, run_id: str, query: str) -> None:
        st, gaps = self.store, []

        self._stage(run_id, "resolving")
        company = self.market.resolve(query)
        st.update(run_id, company=f"{company.name} ({company.symbol})")
        self.emit(run_id, "company", name=company.name, symbol=company.symbol,
                  sector=company.sector, industry=company.industry)

        self._stage(run_id, "collecting")
        market_ev = self.market.facts(company)
        if not market_ev:
            gaps.append("No market data could be retrieved from Yahoo Finance.")
        index = Index(self.s.chunk_chars)
        sources = self._collect_web(company, index, gaps)
        self.emit(run_id, "collected",
                  facts=[{"id": e.id, "text": e.text} for e in market_ev],
                  documents=len(sources), chunks=len(index.items), sources=sources)

        self._stage(run_id, "analysing")
        by_id = {e.id: e for e in market_ev + index.items}
        round1, shown = {}, {}
        for name in ag.AGENTS:
            self._check(run_id)
            passages = index.search(f"{company.name} {ag.AGENTS[name]['query']}", self.s.passages_per_agent)
            shown[name] = {e.id for e in market_ev} | {e.id for e in passages}
            self.emit(run_id, "agent_start", agent=name, phase="analysis", passages=len(passages))
            try:
                res = ag.analyse(self.llm, name, company, market_ev, passages)
            except Exception as exc:
                gaps.append(f"{ag.AGENTS[name]['role']} failed: {exc}")
                self.emit(run_id, "agent_done", agent=name, stance="", gaps=[], error=str(exc))
                continue
            round1[name] = res
            for c in res["claims"]:
                self.emit(run_id, "agent_claim", agent=name, text=c["text"], cite=c["cite"])
            self.emit(run_id, "agent_done", agent=name, stance=res["stance"], gaps=res["gaps"])

        if not round1:
            raise RuntimeError("no agent produced an analysis")

        self._stage(run_id, "debating")
        round2, challenges = {}, []
        for name, own in round1.items():
            self._check(run_id)
            others = {k: v for k, v in round1.items() if k != name}
            self.emit(run_id, "agent_start", agent=name, phase="debate", passages=0)
            try:
                r = ag.debate(self.llm, name, own, others)
            except Exception as exc:
                round2[name] = {"claims": own["claims"], "gaps": [], "challenges": []}
                gaps.append(f"{ag.AGENTS[name]['role']} skipped the debate: {exc}")
                self.emit(run_id, "revision", agent=name, claims=own["claims"], skipped=True)
                continue
            round2[name] = r
            for c in r["challenges"]:
                item = {**c, "from": name}
                challenges.append(item)
                self.emit(run_id, "challenge", **item)
            self.emit(run_id, "revision", agent=name, claims=r["claims"])

        self._stage(run_id, "verifying")
        verified, flagged, counts = {}, [], {}
        for name, r in round2.items():
            verified[name], checked = [], []
            for c in r["claims"]:
                status = verify_claim(c, by_id, shown[name])
                counts[status] = counts.get(status, 0) + 1
                checked.append({**c, "status": status})
                (verified[name] if status == "ok" else flagged).append({**c, "agent": name, "status": status})
            self.emit(run_id, "verified", agent=name, claims=checked)
        for name in round1:
            gaps += round1[name]["gaps"] + round2.get(name, {}).get("gaps", [])
        gaps = list(dict.fromkeys(gaps))

        self._stage(run_id, "reporting")
        stances = {n: v["stance"] for n, v in round1.items()}
        outlook = ag.estimate_outlook(self.llm, company, market_ev, verified, stances, challenges)
        self.emit(run_id, "outlook", **outlook)

        self.emit(run_id, "report_start")
        if any(verified.values()):
            body = self._stream_report(run_id, company, verified, challenges, gaps)
        else:
            body = "No claim could be verified against the retrieved evidence, so no analysis is shown."
            gaps.append("No verified claims.")
        self.emit(run_id, "report_done", text=body)
        used = set(re.findall(r"\b[EM]\d+\b", body))
        report = body + "\n\n" + self._appendix(by_id, used, flagged, gaps)

        short = verdict(self.llm, company.name, [c["text"] for v in verified.values() for c in v], gaps)
        result = {
            "verdict": short,
            "company": company.__dict__,
            "report_markdown": f"## Final verdict: {short['call']}\n\n{short['summary']}\n\n{report}",
            "body_markdown": body,
            "stances": stances,
            "outlook": outlook,
            "claims_verified": verified,
            "claims_flagged": flagged,
            "verification_counts": counts,
            "challenges": challenges,
            "gaps": gaps,
            "evidence": {k: e.__dict__ for k, e in by_id.items() if k in used},
        }
        status = "completed_with_gaps" if gaps else "completed"
        self.emit(run_id, "completed", status=status, result=result)
        st.update(run_id, status=status, result=result)

    def _stream_report(self, run_id, company, verified, challenges, gaps) -> str:
        buf, last = [], [time.monotonic()]

        def flush():
            if buf:
                self.emit(run_id, "report_delta", text="".join(buf))
                buf.clear()
            last[0] = time.monotonic()

        def on_delta(text: str) -> None:
            buf.append(text)
            if sum(map(len, buf)) >= 60 or time.monotonic() - last[0] > 0.4:
                flush()
                self._check(run_id)

        body = ag.write_report(self.llm, company, verified, challenges, gaps, on_delta=on_delta)
        flush()
        return body

    def _collect_web(self, company: Company, index: Index, gaps: list[str]) -> list[dict]:
        sources: list[dict] = []
        if self.searcher is None:
            gaps.append("Web search is not configured (TAVILY_API_KEY), so no filings or news were read.")
            return sources
        queries = [
            f"{company.name} annual report investor relations",
            f"{company.name} quarterly results press release",
            f"{company.name} latest news",
            f"India {company.sector or company.industry or 'economy'} sector outlook inflation RBI",
        ]
        seen = set()
        own = _domain(company.website) if company.website else ""
        for q in queries:
            try:
                hits = self.searcher.search(q, self.s.results_per_search)
            except Exception as exc:
                gaps.append(f"Search failed for '{q}': {exc}")
                continue
            for h in hits:
                url = h["url"]
                if not url or url in seen or len(sources) >= self.s.max_docs:
                    continue
                seen.add(url)
                doc = self.fetcher.fetch(url)
                text = doc.text if doc else h.get("content", "")
                if not text:
                    continue
                label = _domain(url) + (" (company site)" if own and own in _domain(url) else "")
                index.add(text, label, url)
                sources.append({"label": label, "url": url})
        if not sources:
            gaps.append("No web documents could be retrieved.")
        return sources

    @staticmethod
    def _appendix(by_id, used, flagged, gaps) -> str:
        lines = ["---", "## Sources cited"]
        for i in sorted(used):
            e = by_id.get(i)
            if e:
                lines.append(f"- **{i}** {e.source}" + (f" — {e.url}" if e.url else ""))
        if flagged:
            lines += ["", "## Unverified claims (not used in the note)"]
            lines += [f"- [{c['agent']}] {c['text']} — {c['status']}" for c in flagged]
        if gaps:
            lines += ["", "## Missing evidence and problems"]
            lines += [f"- {g}" for g in gaps]
        return "\n".join(lines)
