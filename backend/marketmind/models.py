from dataclasses import dataclass


@dataclass
class Evidence:
    id: str
    text: str
    source: str
    url: str = ""


@dataclass
class Company:
    symbol: str
    name: str
    sector: str = ""
    industry: str = ""
    website: str = ""
