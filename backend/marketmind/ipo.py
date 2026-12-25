"""IPO research: official filings -> page-cited evidence -> five agents -> debate -> verified report."""
import io
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel

from . import agents as ag
from . import ipo_finder, ipo_market
from .index import Index
from .models import Company
from .sources import Fetcher, TavilySearch
from .verify import verify_claim

OFFICIAL = ("sebi.gov.in", "nseindia.com", "bseindia.com", "bsesme.com", "nsearchives.nseindia.com")
MAX_PDF, MAX_PAGES, TIMEOUT = 30_000_000, 600, 300


def official(url: str) -> bool:
    p = urlparse(url)
    host = p.hostname or ""
    return p.scheme == "https" and any(host == d or host.endswith("." + d) for d in OFFICIAL)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def discover(searcher) -> list[dict]:
    found = {}
    for q in ("SEBI draft red herring prospectus filing pdf", "NSE BSE IPO red herring prospectus pdf",
              "SME IPO prospectus pdf BSE SME NSE Emerge"):
        try:
            hits = searcher.search(f"{q} {datetime.now().year}", 10)
        except Exception:
            continue
        for h in hits:
            if official(h["url"]):
                found[h["url"]] = {"title": h["title"], "url": h["url"], "retrieved_at": now()}
    return list(found.values())


def read_pdf(url: str) -> list[str]:
    fetcher = Fetcher()
    fetcher.MAX_BYTES = MAX_PDF
    body, _, final = fetcher._get(url)
    if not final.startswith("https://") or not body.startswith(b"%PDF"):
        raise ValueError("The link is not a readable PDF.")
    from pypdf import PdfReader
    return [p.extract_text() or "" for p in PdfReader(io.BytesIO(body)).pages[:MAX_PAGES]]


def research(llm, company: str, url: str, pages: list[str], step) -> dict:
    index = Index(1200)
    for n, text in enumerate(pages, 1):
        index.add(text, f"offer document p.{n}", f"{url}#page={n}")
    if not index.items:
        raise ValueError("No text could be extracted. The PDF may be scanned.")
    by_id = {e.id: e for e in index.items}
    subject = Company(symbol="IPO", name=company)
    round1, shown, gaps = {}, {}, []
    for name, spec in ag.AGENTS.items():
        step(f"{spec['role']}: researching")
        passages = index.search(f"{spec['query']} objects of the offer risk factors", 7)
        shown[name] = {e.id for e in passages}
        try:
            round1[name] = ag.analyse(llm, name, subject, [], passages)
        except Exception as exc:
            gaps.append(f"{spec['role']} failed: {exc}")
    if not round1:
        raise ValueError("; ".join(gaps))
    findings, challenges = {}, []
    for name, own in round1.items():
        role = ag.AGENTS[name]["role"]
        step(f"{role}: cross-examining")
        others = {k: v for k, v in round1.items() if k != name}
        try:
            r = ag.debate(llm, name, own, others)
        except Exception as exc:
            gaps.append(f"{role} skipped the debate: {exc}")
            r = {"claims": own["claims"], "challenges": [], "gaps": []}
        challenges += [{**c, "from": name} for c in r["challenges"]]
        # Revised claims may cite what colleagues saw, since the debate shares their citations.
        allowed = set().union(*shown.values())
        findings[name] = {
            "role": role, "stance": own["stance"], "initial": own["claims"],
            "claims": [{**c, "status": verify_claim(c, by_id, allowed)} for c in r["claims"]],
        }
        gaps += own["gaps"] + r["gaps"]
    used = {i for f in findings.values() for c in f["claims"] for i in c["cite"]}
    used |= {i for c in challenges for i in c["cite"]}
    return {
        "findings": findings, "challenges": challenges, "gaps": list(dict.fromkeys(gaps)),
        "pages_read": len(pages),
        "evidence": {i: by_id[i].__dict__ for i in used if i in by_id},
    }


class AnalyseIn(BaseModel):
    company: str


def job(app, rid: str, company: str) -> None:
    col = app.state.store.db["ipo_research"]

    def step(text: str) -> None:
        col.update_one({"id": rid}, {"$push": {"progress": text}})

    try:
        s = app.state.settings
        llm = app.state.pipeline_factory(s, app.state.store).llm
        if not s.tavily_api_key:
            raise ValueError("Finding offer documents needs TAVILY_API_KEY.")
        step("Searching for the offer document")
        fetcher = Fetcher()
        fetcher.MAX_BYTES = MAX_PDF
        urls = ipo_finder.candidates(company, TavilySearch(s.tavily_api_key), fetcher, official)
        step(f"Checking {len(urls)} candidate documents")
        doc = ipo_finder.find(company, urls, read_pdf, official)
        if not doc:
            raise ValueError("No offer document for this company could be found and verified yet. Try again later.")
        source = {k: doc[k] for k in ("url", "type", "official")}
        col.update_one({"id": rid}, {"$set": {"document": source}})
        report = research(llm, company, doc["url"], doc["pages"], step)
        if not doc["official"]:
            report["gaps"].insert(0, "The offer document came from a site other than SEBI, NSE or BSE.")
        try:
            key = s.tavily_api_key
            report["gmp"] = ipo_market.gmp(company, TavilySearch(key) if key else None)
        except Exception:
            report["gmp"] = None
        col.update_one({"id": rid}, {"$set": {"status": "completed", "report": report, "completed_at": now()}})
    except Exception as exc:
        col.update_one({"id": rid}, {"$set": {"status": "failed", "error": str(exc)}})


def build(current_user) -> APIRouter:
    router = APIRouter()

    def col(request: Request):
        c = request.app.state.store.db["ipo_research"]
        cutoff = (datetime.now(timezone.utc) - timedelta(seconds=TIMEOUT)).isoformat()
        c.update_many({"status": "running", "created_at": {"$lt": cutoff}},
                      {"$set": {"status": "failed", "error": "The server time limit was reached."}})
        return c

    @router.get("/ipos")
    def filings(request: Request, user: dict = Depends(current_user)):
        key = request.app.state.settings.tavily_api_key
        if not key:
            raise HTTPException(503, "IPO discovery needs TAVILY_API_KEY.")
        cache = getattr(request.app.state, "ipo_cache", None)
        if not cache or cache[0] < datetime.now() - timedelta(hours=6) or not cache[1]:
            cache = (datetime.now(), discover(TavilySearch(key)))
            request.app.state.ipo_cache = cache
        return cache[1]

    def searcher(request: Request):
        key = request.app.state.settings.tavily_api_key
        return TavilySearch(key) if key else None

    @router.get("/ipos/market/{tab}")
    def market(tab: str, request: Request, user: dict = Depends(current_user)):
        if tab not in ipo_market.PATHS:
            raise HTTPException(404, "Unknown list.")
        state = request.app.state
        try:
            return ipo_market.listing(tab, searcher(request),
                                      lambda: state.pipeline_factory(state.settings, state.store).llm)
        except Exception:
            raise HTTPException(502, "IPO data is unavailable right now. Try again later.")

    @router.get("/ipos/gmp")
    def premium(name: str, request: Request, user: dict = Depends(current_user)):
        try:
            return {"gmp": ipo_market.gmp(name[:120], searcher(request))}
        except Exception:
            raise HTTPException(502, "GMP lookup failed.")

    @router.post("/ipo-research", status_code=202)
    def start(body: AnalyseIn, request: Request, bg: BackgroundTasks, user: dict = Depends(current_user)):
        company = body.company.strip()[:120]
        if not company:
            raise HTTPException(422, "Enter a company name.")
        c = col(request)
        if c.count_documents({"user_id": user["id"], "status": "running"}):
            raise HTTPException(409, "You already have IPO research running.")
        rid = uuid.uuid4().hex[:12]
        c.insert_one({"id": rid, "user_id": user["id"], "company": company, "status": "running", "progress": [], "created_at": now()})
        bg.add_task(job, request.app, rid, company)
        return {"id": rid}

    @router.get("/ipo-research")
    def history(request: Request, user: dict = Depends(current_user)):
        return list(col(request).find({"user_id": user["id"]}, {"_id": 0, "report": 0})
                    .sort("created_at", -1).limit(30))

    @router.get("/ipo-research/{rid}")
    def one(rid: str, request: Request, user: dict = Depends(current_user)):
        doc = col(request).find_one({"id": rid, "user_id": user["id"]}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Research not found.")
        return doc

    return router
