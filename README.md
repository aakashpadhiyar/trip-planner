# Trip Planner

<img src="assets/logo.png" alt="Trip Planner" width="360">

**Live:** https://aakashpadhiyar.github.io/trip-planner/

An AI trip planner for India. Enter where you're starting, where you're going, the date, days, travellers and a budget in ₹ — get every transport option with the exact change-over points, hotel prices, places to visit, hidden gems, local food, a cost breakdown and a day-by-day itinerary, with the route on a map.

## Features

- **Search bar** — From ⇄ To (swap button), Depart date, Days, Budget (₹), Travellers, and up to 2 transport modes (Flight / Train / Bus / Car).
- **Place suggestions** — town, city and area names with type icons as you type (OpenStreetMap Nominatim).
- **Map** — From → To pins with the road route, distance and drive time (Leaflet + OSRM).
- **Routes** — one end-to-end route per mode, leg by leg (operator, duration, cost) with a "Change at" box showing where to switch (e.g. bus → Delhi ISBT → flight → local taxi).
- **Plan** — cost breakdown vs budget, hotels with ₹/night, places to visit, hidden gems, local food with prices, day-by-day itinerary.
- **Photos** — destination banner and place/food images from Wikipedia.
- **Collapsible sections** — every section, route card and itinerary day expands/collapses.
- **Saved trips** — last 10 plans kept in your browser (localStorage).

## Run

**Fast mode (recommended):**

```bash
node server.js
```

then open http://localhost:8765 (no install, no dependencies — Node 18+).

**Plain mode:** open `index.html` directly in a browser. Works, but slower (see providers below).

> **GitHub Pages:** the hosted site works out of the box through the Pollinations fallback (about 2 minutes per plan, measured ~100 s). Deploy the Cloudflare Worker below for the faster Kilo path (about 1 minute).

## Project structure

```
index.html
css/style.css
js/app.js
assets/        icon.svg (favicon), icon-512.png, logo.svg, logo.png
server.js      local static server + proxy for the Kilo free AI gateway
worker/        Cloudflare Worker version of that proxy (for GitHub Pages)
```

## AI providers (all free, no key)

Tried in order, with automatic fallback on any error (429, 5xx, bad JSON):

| Provider | How | Notes |
|---|---|---|
| **Kilo free gateway** (`kilo-auto/free`) | via `server.js` (`/ai`) | Default. No reply-size cap; the 3 parts of a plan run in parallel (~1 min total). The gateway sends no CORS headers, hence the local proxy. |
| **Pollinations** | direct from the browser | Fallback. Works from the hosted GitHub Pages site, but answers `403 Missing Turnstile token` from `localhost` / `file://` pages (use `node server.js` there). Capped at ~1500 tokens per reply and 1 reply per 45 s per IP, so parts run one at a time (~2 min). |

Tested and **not usable** without an account or credits: `g4f.space` (402 "no cake credits"), `gen.pollinations.ai` (401, needs a key), Kilo `/api/gateway` (401). Puter.js is a browser SDK that needs the visitor to sign in; not wired in. Kilo exposes no rate-limit headers, so the actual limit is unknown.

## Faster AI on GitHub Pages (Cloudflare Worker, free)

Deployed at `https://trip-planner-ai.aakashpadhiyar.workers.dev` and already set as `WORKER` in `js/app.js`. To deploy your own:

```bash
cd worker
npx wrangler login      # once, opens the browser
npx wrangler deploy     # prints https://trip-planner-ai.<you>.workers.dev
```

Paste that URL into `const WORKER = ''` in `js/app.js`, commit and push. The Worker only forwards chat requests from `https://aakashpadhiyar.github.io` (and localhost), only allows two free models (`kilo-auto/free`, `nvidia/nemotron-3.5-lightning:free`), caps output at 8000 tokens and rejects bodies over 100 KB. The same Worker also serves [StudyAI](https://github.com/aakashpadhiyar/studyai-web). Edit `ALLOWED` in `worker/worker.js` if you host elsewhere.

## Notes

- Powered by the free open [Pollinations](https://pollinations.ai) AI API (and the free Kilo gateway).
- Prices are AI estimates — verify before booking.
- Place search uses the public Nominatim service (≤1 request/second, India only). For heavy traffic, swap in your own Photon/Nominatim instance (`GEO` in `js/app.js`).
- Credits: OpenStreetMap contributors (search, tiles), Leaflet, OSRM, Wikipedia (photos).

## Author

Developed by **aakashpadhiyar** — [aakashpadhiyar.github.io](https://aakashpadhiyar.github.io/)
(also shown at the bottom of the app's sidebar).
