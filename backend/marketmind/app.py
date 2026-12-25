from .config import Settings
from .llm import GroqLLM
from .market import YahooMarket
from .pipeline import Pipeline
from .sources import Fetcher, TavilySearch
from .store import Store


def make_pipeline(settings: Settings, store: Store) -> Pipeline:
    llm = GroqLLM(settings.groq_api_key, settings.groq_model, settings.reasoning_effort)
    searcher = TavilySearch(settings.tavily_api_key) if settings.tavily_api_key else None
    return Pipeline(llm, YahooMarket(), searcher, Fetcher(settings.doc_char_limit), store, settings)
