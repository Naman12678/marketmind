# MarketMind

Research Indian listed companies with five AI analysts (Bull, Bear, Quant, Macro, Risk). You watch them make their
points one by one, argue in a debate round, review the scenario outlook & predicted price range, and read a note
where every claim is checked against sources.

## Project Structure

```text
marketmind/
├── api/
│   └── index.py             # Vercel Python serverless entrypoint (FastAPI)
├── backend/
│   ├── marketmind/          # FastAPI app, multi-agent pipeline, auth, EmailJS, MongoDB store
│   │   └── web/             # Built React frontend served by FastAPI / Vercel CDN
│   └── requirements.txt     # Production Python dependencies
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts       # Outputs production build to ../backend/marketmind/web
│   └── src/
│       ├── components/      # Shared UI components & charts
│       ├── lib/             # API client, theme controller, prefs, stream reducer
│       ├── pages/           # Application routes & pages
│       └── styles.css       # Light/dark CSS variable theme system
├── requirements.txt         # Root pointer for Vercel (`-r backend/requirements.txt`)
├── vercel.json              # Vercel build, function & SPA rewrite configuration
├── pyproject.toml           # Project metadata
├── .env.example             # Environment variable template
└── .gitignore
```

## Theme System

CSS variables in `frontend/src/styles.css` with two modes toggled via the `.dark` class on `<html>`:

| Token | Light Theme (Default) | Dark Theme (`html.dark`) |
| --- | --- | --- |
| Background (`--bg`) | Cream parchment `#FFFDF1` | Pure black `#000000` |
| Cards (`--card`) | Pure white `#FFFFFF` | Near-black `#0D0D0D` |
| Accent (`--accent`) | Saffron orange `#FF9644` | Electric purple `#9929EA` |
| Up / Positive (`--up`) | Forest green `#2D7A3A` | Neon green `#00E676` |
| Down / Negative (`--down`) | Deep red `#C0392B` | Hot pink `#FF5FCF` |

## Run Locally

```bash
pip install -r backend/requirements.txt
cp .env.example .env                    # fill in MONGODB_URI, GROQ_API_KEY, TAVILY_API_KEY, EMAILJS_*
uvicorn marketmind.api:app --app-dir backend
```

For frontend development:

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api to :8000)
npm run build      # Type-checks and builds into ../backend/marketmind/web
```

## Environment Variables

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
| `MARKETMIND_SECURE_COOKIES` | Set to `1` on HTTPS deployments |

In EmailJS under **Account → Security**, enable **Allow EmailJS API for non-browser applications**.

## Deploy on Vercel

1. Push this repo (do **not** commit `.env`).
2. Import it in Vercel and add all environment variables above in **Project Settings → Environment Variables** (with `MARKETMIND_SECURE_COOKIES=1`).
3. Deploy — `vercel.json` builds the frontend into `backend/marketmind/web`, routes `/api/*` to `api/index.py`, and rewrites SPA routes to `index.html`.

> **Note on background research runs:** FastAPI `BackgroundTasks` (long-running multi-agent research jobs and SSE streams) can be cut off after the response returns on serverless platforms like Vercel. For uninterrupted live research runs, deploy the backend on a persistent host (e.g. Render, Railway, or Fly.io).

## Notes

- Yahoo Finance data is for personal use.
- For information only. Not investment advice.
