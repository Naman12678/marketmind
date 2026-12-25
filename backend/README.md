# MarketMind

Research Indian listed companies with five AI analysts (Bull, Bear, Quant, Macro, Risk). You watch them make their
points one by one, argue in a debate round, review the scenario outlook and predicted price range, and read a note
where every claim is checked against sources.

The project is two folders:

```text
marketmind/
├── backend/     FastAPI app, multi-agent pipeline, auth, EmailJS, MongoDB   (this folder)
└── frontend/    React + Vite web app
```

## Backend structure

```text
backend/
├── marketmind/          # the Python package
│   ├── api.py           # FastAPI routes (auth, market data, research, streaming)
│   ├── pipeline.py      # research run: collect, analyse, debate, verify, write
│   ├── agents.py        # the five analysts and the report writer
│   ├── store.py         # MongoDB persistence
│   ├── auth.py, emailjs.py, config.py, llm.py, market.py, marketdata.py,
│   │   sources.py, index.py, verify.py, models.py, app.py
│   └── web/             # built frontend (created by `npm run build`, not committed)
├── api/index.py         # Vercel serverless entry point
├── vercel.json          # Vercel build, function and routing config
├── requirements.txt
├── .env.example
└── .gitignore
```

## Run locally

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env          # fill in MONGODB_URI, GROQ_API_KEY, TAVILY_API_KEY, EMAILJS_*
uvicorn marketmind.api:app --reload
```

The API runs on http://127.0.0.1:8000. For the web app, either run the frontend dev server (see `../frontend`) or build it
once with `npm run build` in `frontend/`, after which FastAPI also serves it at the same address.

## Environment variables

Set these in `backend/.env` locally, or in the host's settings when deployed.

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
| `MARKETMIND_SECURE_COOKIES` | Set to `1` on HTTPS deployments |

Email verification turns on by itself when the three required EmailJS values are set. In EmailJS under
**Account → Security**, enable **Allow EmailJS API for non-browser applications**.

## Deploy on Vercel

1. Push the repository (do **not** commit `.env`).
2. Import it in Vercel and set **Root Directory** to `backend`. Keep **Include source files outside of the Root Directory
   in the Build Step** enabled, because the build reads `../frontend`.
3. Add all environment variables above under **Project Settings → Environment Variables**, with
   `MARKETMIND_SECURE_COOKIES=1`.
4. Deploy. `vercel.json` builds the frontend into `marketmind/web`, routes `/api/*` to `api/index.py`, and rewrites app
   routes to `index.html`.

> **Background research runs:** FastAPI `BackgroundTasks` (long multi-agent research jobs and live streams) can be cut
> off after the response returns on serverless platforms like Vercel. For uninterrupted live runs, host the backend on a
> persistent service such as Render, Railway or Fly.io.

## Notes

- Yahoo Finance data is for personal use.
- For information only. Not investment advice.
