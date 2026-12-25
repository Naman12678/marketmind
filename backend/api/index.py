"""Vercel Python serverless entrypoint exposing the FastAPI app."""

import sys
from pathlib import Path

# The `marketmind` package sits one level above this `api/` folder.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.marketmind.api import create_app

app = create_app()
