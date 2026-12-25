"""Vercel Python serverless entrypoint exposing the FastAPI app."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from marketmind.api import create_app

app = create_app()
