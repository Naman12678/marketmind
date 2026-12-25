from .config import Settings, load_settings
from .llm import GroqLLM
from .market import YahooMarket
from .pipeline import Pipeline
from .sources import Fetcher, TavilySearch
from .store import Store


def make_pipeline(settings: Settings, store: Store) -> Pipeline:
    llm = GroqLLM(settings.groq_api_key, settings.groq_model, settings.reasoning_effort)
    searcher = TavilySearch(settings.tavily_api_key) if settings.tavily_api_key else None
    return Pipeline(llm, YahooMarket(), searcher, Fetcher(settings.doc_char_limit), store, settings)


def build_pipeline():
    s = load_settings()
    store = Store(s.mongodb_uri, s.mongodb_db)
    return make_pipeline(s, store), store
