"""Vercel Python serverless entrypoint exposing the FastAPI app."""

import sys
from pathlib import Path

# `backend/` is the Vercel project root; add it so `marketmind` is importable.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from marketmind.api import create_app

app = create_app()
