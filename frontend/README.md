# MarketMind frontend

React 18, TypeScript and Vite. It talks to the FastAPI app in `../backend` through `/api`.

## Run

```bash
npm install
npm run dev        # http://localhost:5173, proxies /api to http://127.0.0.1:8000 (start the backend too)
npm run build      # type-checks, then builds into ../backend/marketmind/web
```

## Structure

```text
frontend/
├── index.html
├── package.json
├── vite.config.ts       # build output goes to ../backend/marketmind/web
├── tsconfig.json
└── src/
    ├── components/      # shared UI (layout, charts, search, note view)
    ├── lib/             # API client, theme, saved preferences, live-run stream reducer
    ├── pages/           # one file per route
    └── styles.css       # light and dark theme variables
```

## Theme

Colours are CSS variables in `src/styles.css`. Add the class `dark` to `<html>` for dark mode.

| Token | Light (default) | Dark (`html.dark`) |
| --- | --- | --- |
| Background (`--bg`) | Cream parchment `#FFFDF1` | Pure black `#000000` |
| Cards (`--card`) | Pure white `#FFFFFF` | Near-black `#0D0D0D` |
| Accent (`--accent`) | Saffron orange `#FF9644` | Electric purple `#9929EA` |
| Up / positive (`--up`) | Forest green `#2D7A3A` | Neon green `#00E676` |
| Down / negative (`--down`) | Deep red `#C0392B` | Hot pink `#FF5FCF` |
