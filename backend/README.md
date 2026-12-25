# MarketMind backend

FastAPI app, multi-agent pipeline, auth, EmailJS OTP verification, and MongoDB Atlas store.

- **Production backend:** https://backend-9dwo.vercel.app
- **Production frontend:** https://marketmind-liard.vercel.app

## Run locally

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env          # fill in MONGODB_URI, GROQ_API_KEY, TAVILY_API_KEY, EMAILJS_*
uvicorn marketmind.api:app --reload
```

The API runs on http://127.0.0.1:8000 (docs at `/api/docs`).

## Environment variables

| Variable | Description |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string (`mongodb+srv://...`) |
| `MONGODB_DB` | Database name (default: `marketmind`) |
| `GROQ_API_KEY` | Groq API key for the analyst committee |
| `TAVILY_API_KEY` | Optional web search key for filings and news |
| `EMAILJS_SERVICE_ID` | EmailJS service ID for signup OTP verification |
| `EMAILJS_TEMPLATE_ID` | EmailJS template ID (`{{passcode}}`, `{{time}}`, `{{email}}`) |
| `EMAILJS_PUBLIC_KEY` | EmailJS public key |
| `EMAILJS_PRIVATE_KEY` | EmailJS private key *(optional, recommended)* |
| `REQUIRE_EMAIL_VERIFICATION` | `1` to force email verification on, `0` to force it off |
| `ALLOWED_ORIGINS` | Extra comma-separated frontend origins (`https://marketmind-liard.vercel.app` and localhost:5173 are allowed by default) |
| `MARKETMIND_SECURE_COOKIES` | Auto-enabled on Vercel; set to `1` on other HTTPS hosts |
| `COOKIE_SAMESITE` | Defaults to `lax` (recommended with `frontend/vercel.json` `/api/*` rewrite proxy) |

In EmailJS under **Account → Security**, enable **Allow EmailJS API for non-browser applications**.

## Deploy on Vercel (separate backend project)

- **Root Directory:** `backend`
- **Entrypoint:** `api/index.py` (configured via `backend/vercel.json` with `maxDuration: 300`)
- Add the environment variables above in **Project Settings → Environment Variables**.

> **Background research runs:** FastAPI `BackgroundTasks` (long multi-agent research jobs and live streams) can be cut off after the response returns on serverless platforms like Vercel. For uninterrupted live runs, host the backend on a persistent service such as Render, Railway, or Fly.io.
