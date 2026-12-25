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
