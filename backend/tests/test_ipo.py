from marketmind import ipo


class FakeLLM:
    def complete_json(self, system, user):
        claim = {"text": "Revenue was 120 crore.", "cite": ["E1"]}
        return {"stance": "mixed", "claims": [claim], "revised_claims": [claim],
                "challenges": [{"agent": "bull", "point": "Cash flow?", "cite": ["E1"]}]}


def test_research_cites_pages_and_debates():
    pages = ["Revenue growth, risk, debt, cash flow and inflation: revenue was 120 crore."]
    out = ipo.research(FakeLLM(), "Test Ltd", "https://www.sebi.gov.in/x.pdf", pages, lambda s: None)
    assert len(out["findings"]) == 5 and len(out["challenges"]) == 5
    assert out["findings"]["bull"]["claims"][0]["status"] == "ok"
    assert out["evidence"]["E1"]["url"].endswith("#page=1")


def test_only_official_https_links():
    assert ipo.official("https://nsearchives.nseindia.com/a.pdf")
    assert not ipo.official("http://www.sebi.gov.in/a.pdf")
    assert not ipo.official("https://sebi.gov.in.evil.com/a.pdf")


def test_gmp_needs_company_and_figure():
    from marketmind import ipo_market as m
    hit = {"title": "Acme Foods IPO GMP today is ₹45", "url": "https://x"}
    assert m.parse_gmp("Acme Foods", [hit])["value"] == 45
    assert m.parse_gmp("Other Co", [hit]) is None
    assert m.row({"company": "Acme", "securityType": "SME"})["type"] == "SME"


def test_finder_picks_the_right_companys_rhp():
    from marketmind import ipo_finder as f
    docs = {"https://a/draft.pdf": ["Draft Red Herring Prospectus Acme Foods Limited"],
            "https://a/other.pdf": ["Red Herring Prospectus Zed Limited"],
            "https://a/rhp.pdf": ["Red Herring Prospectus Acme Foods Limited"]}
    best = f.find("Acme Foods Ltd", list(docs), docs.__getitem__, lambda u: True)
    assert best["url"].endswith("rhp.pdf") and best["type"] == "RHP"


def test_financials_are_checked_and_scored():
    from marketmind import ipo_context as c

    class LLM:
        def complete_json(self, s, u):
            return {"unit": "crore", "periods": [{"period": "FY2025", "page": 1, "revenue": "100", "pat": "999"},
                                                 {"period": "FY2026", "page": 1, "revenue": "150", "pat": "15"}]}

    fin = c.extract_financials(LLM(), ["Revenue from operations 150 100 Profit 15"])
    m = c.metrics(fin)
    assert m["revenue_growth_pct"] == 50 and m["net_margin_pct"] == 10
    assert "pat" not in fin["periods"][1]
    assert c.score({"metrics": m, "market": {"gmp": None, "issue": {}}})["coverage_pct"] == 15


def test_research_runs_without_a_document():
    out = ipo.research(FakeLLM(), "Acme", "", [], lambda s: None, [("GMP Rs 10", "gmp", "https://x")])
    assert len(out["findings"]) == 5


def test_analyst_rating_must_be_on_the_page():
    from marketmind import ipo_context as c

    class S:
        def search(self, q, n):
            return [{"title": "Acme IPO", "url": "https://x", "content": "Motilal Oswal says subscribe"}]

    class LLM:
        def complete_json(self, s, u):
            return {"views": [{"page": 1, "broker": "Motilal Oswal", "rating": "subscribe", "reason": "growth"},
                              {"page": 1, "broker": "Geojit", "rating": "avoid", "reason": "made up"}]}

    assert [v["broker"] for v in c.analyst_views("Acme", S(), LLM())] == ["Motilal Oswal"]


def test_verdict_falls_back_without_evidence_or_a_valid_call():
    from marketmind.verdict import verdict

    class LLM:
        def complete_json(self, s, u):
            return {"call": "Buy", "summary": "x"}

    assert verdict(LLM(), "Acme", [], [])["call"] == "Not enough evidence"
    assert verdict(LLM(), "Acme", ["a"], [])["call"] == "Not enough evidence"
