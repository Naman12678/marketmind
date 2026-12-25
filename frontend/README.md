# MarketMind frontend

React 18, TypeScript, and Vite.

- **Production frontend:** https://marketmind-liard.vercel.app
- **Production backend:** https://backend-9dwo.vercel.app (proxied via `/api/*` in `vercel.json`)

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173, proxies /api to http://127.0.0.1:8000 (start backend too)
npm run build      # type-checks and builds into dist/
```

## Deploy on Vercel (separate frontend project)

- **Root Directory:** `frontend`
- **Output Directory:** `dist`
- `frontend/vercel.json` rewrites `/api/(.*)` to `https://backend-9dwo.vercel.app/api/$1` so cookies remain first-party on `marketmind-liard.vercel.app`, and rewrites app routes to `/index.html`.
