# RouteGuard AI — Weather-Aware Truck Routing

RouteGuard AI helps truck drivers and fleet operators choose the **safest**
route between an origin and destination by generating three alternative routes
and evaluating the **weather risk** along each one — accounting for the truck's
load weight and the estimated arrival time at every checkpoint.

The core of the product is not the map; it is an **auditable
weather-aware recommendation engine** where every recommendation traces back to
real route geometry, per-checkpoint weather at estimated arrival times, the
truck load, and a fixed set of documented risk rules.

---

## 1. Overview

Given an origin, destination, departure time, truck load, and a sampling
interval, RouteGuard AI:

1. Geocodes the endpoints.
2. Generates **three genuinely distinct driving routes**.
3. Samples weather at checkpoints every **10 / 25 / 50 miles** along each
   route's *real geometry*.
4. Computes each checkpoint's **arrival time** (`departure + travel time`) using
   per-segment route durations, and queries the forecast at that time.
5. Classifies wind / rain / snow risk, applies **load-adjusted** upgrades, and
   aggregates **distance-weighted** route statistics.
6. Ranks routes with a strict **lexicographic** policy and a **NO-TRAVEL safety
   override**, then explains the winner in plain language.
7. Renders an interactive map with a **weather heatmap** and a **0–48h forecast
   slider**.

## 2. Features

- Searchable origin/destination with autocomplete + geocoding.
- Departure date/time with correct timezone handling.
- Load weight in **lb or kg** (converted to lb internally).
- Three genuine route alternatives (with a documented waypoint fallback).
- Checkpoint sampling along real geometry with per-segment arrival times.
- Weather normalized to **mph / in-hr / in-hr** with documented conversions.
- Exact wind/rain/snow thresholds + load rules (fully unit-tested).
- Distance-weighted route aggregation; per-category miles sum to total.
- Lexicographic recommendation engine + NO-TRAVEL policy.
- Interactive Leaflet map: 3 routes, risk-colored heatmap corridor, clickable
  checkpoints with detailed popups, legend, route selection.
- **0–48h forecast slider** that re-evaluates the corridor without refetching.
- Transparent handling of missing weather (UNKNOWN, never silently LOW).
- Route comparison cards + table + dynamic recommendation panel.

## 3. Architecture

```
routeguard-ai/
├── backend/                     # Django + DRF (stateless, no database)
│   ├── config/                  # settings, urls, wsgi
│   └── routing/
│       ├── services/
│       │   ├── geocoding_service.py   # Nominatim
│       │   ├── routing_service.py     # OSRM + waypoint fallback
│       │   ├── checkpoint_service.py  # geometry interpolation + arrival times
│       │   ├── weather_service.py     # Open-Meteo batched + unit conversions
│       │   ├── risk_engine.py         # thresholds + load rules (graded core)
│       │   ├── route_scoring.py       # aggregation + lexicographic ranking
│       │   └── analysis_service.py    # orchestration
│       ├── serializers.py       # request validation
│       ├── views.py             # analyze / forecast / autocomplete / health
│       ├── urls.py
│       └── tests/               # 57 pytest cases
└── frontend/                    # React + TS + Vite + Tailwind + Leaflet
    └── src/
        ├── lib/                 # api, types, risk colors, geo, formatting
        └── components/          # form, map, heatmap slider, cards, table, …
```

The backend is **stateless** — it holds no database and simply orchestrates
external APIs, caching responses in-memory. The risk engine is the single
source of truth and is exercised by the test suite independently of any network
access.

## 4. Technology stack

**Frontend:** React 18, TypeScript, Vite, Tailwind CSS, **MapLibre GL JS**
(navigation map — rotation / pitch / heading-up), **Framer Motion** (transitions),
Recharts, lucide-react. (UI primitives are hand-built in a shadcn/ui style.)
The frontend is a **live, Google-Maps-style truck-navigation experience** — see
§20 below. It talks to the unchanged backend via the same `analyzeRoutes`
contract (the driver's location is sent as the `origin`).

**Backend:** Python 3.11, Django 5, Django REST Framework, `requests`,
`python-dotenv`, pytest.

## 5. API providers

| Concern    | Provider            | Key required | Why |
|------------|---------------------|--------------|-----|
| Routing    | **OSRM** (demo)     | No           | Supports `alternatives` + per-segment `annotations` (distance & duration) for accurate variable-speed arrival times. |
| Geocoding  | **Nominatim** (OSM) | No           | Free place search + autocomplete. |
| Weather    | **Open-Meteo**      | No           | Keyless hourly forecast; supports multi-point batching. |
| Map tiles  | **OpenStreetMap**   | No           | Keyless raster tiles. |

> The app runs **out of the box with no API keys**. All providers are
> configurable via environment variables so you can point to a self-hosted OSRM
> or a paid tier.

### Known API limitations
- **OSRM demo server** is rate-limited and often returns fewer than 3 native
  alternatives. We fall back to perpendicular via-waypoints (documented in
  `routing_service.py`) to obtain distinct, validated real-road routes.
- **Nominatim** blocks User-Agents containing `example.com`; use a real
  identifier (the default avoids this).
- **Open-Meteo** forecast horizon is finite. Times outside the available window
  are reported as **unavailable** — never fabricated.
- Open-Meteo returns hourly **accumulation**; since each bucket is one hour
  wide we use it as the hourly intensity and flag it with
  `rate_is_hourly_accumulation`.

## 6. Environment variables

See `backend/.env.example` and `frontend/.env.example`.

**Backend**
| Var | Default | Notes |
|-----|---------|-------|
| `DJANGO_SECRET_KEY` | dev key | Set a real secret in production. |
| `DJANGO_DEBUG` | `True` | `False` in production. |
| `DJANGO_ALLOWED_HOSTS` | localhost | Comma-separated. |
| `CORS_ALLOWED_ORIGINS` | localhost:5173 | Comma-separated frontend origins. |
| `CORS_ALLOW_ALL` | `False` | Convenience toggle. |
| `OSRM_BASE_URL` | public OSRM | |
| `NOMINATIM_BASE_URL` | public Nominatim | |
| `GEOCODER_USER_AGENT` | `Mozilla/5.0 (compatible; RouteGuardAI/1.0)` | No `example.com`. |
| `OPEN_METEO_BASE_URL` | public Open-Meteo | |
| `HTTP_TIMEOUT` | `30` | Outbound HTTP timeout (s). |

**Frontend**
| Var | Default | Notes |
|-----|---------|-------|
| `VITE_API_BASE_URL` | `http://localhost:8000/api` | Backend API base. |

## 7–10. Installation & running locally

### Prerequisites
Node 18+, Python 3.11+.

### Backend setup
```bash
cd backend
python -m venv venv
# Windows:  venv\Scripts\activate       macOS/Linux:  source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # optional; defaults work keyless
python manage.py runserver 127.0.0.1:8000
```
Backend runs at `http://localhost:8000`. No migrations are needed (no database).

### Frontend setup
```bash
cd frontend
npm install
cp .env.example .env            # optional
npm run dev
```
Frontend runs at `http://localhost:5173`. If that port is already in use,
Vite exits with an error instead of silently switching to another port; stop
the other frontend process and rerun `npm run dev`.

Open the frontend, plan a trip, and click **Analyze Routes**.

## 11. Risk calculation methodology

Each checkpoint's weather is normalized, then each hazard is classified
independently:

**Wind (mph):** `<25` LOW · `25–<35` MODERATE · `35–<45` HIGH · `45–<55` SEVERE
· `≥55` NO-TRAVEL.

**Rain (in/hr):** `<0.10` LOW · `0.10–0.25` MODERATE · `>0.25–0.50` HIGH ·
`>0.50–1.00` SEVERE · `>1.00` NO-TRAVEL.

**Snow (in/hr):** `<0.5` LOW · `0.5–1.0` MODERATE · `>1.0–2.0` HIGH ·
`>2.0–3.0` SEVERE · `>3.0` NO-TRAVEL.

The checkpoint **base risk is the single worst hazard** (never averaged, so an
individual severe hazard is never hidden). Severity scale: LOW 0, MODERATE 1,
HIGH 2, SEVERE 3, NO-TRAVEL 4. Missing data → **UNKNOWN** (score −1), never LOW.

## 12. Load-adjustment methodology

Applied after base risk, using strict `>` comparisons on load:

- **Rule 1:** wind `≥ 55` mph → NO-TRAVEL for every truck.
- **Rule 2:** wind `45–54` mph **and** load `> 30,000` lb → NO-TRAVEL.
- **Rule 3:** wind `35–44` mph **and** load `> 40,000` lb → SEVERE.

So 30,000 lb does *not* trigger Rule 2, and 40,000 lb does *not* trigger Rule 3.
Implemented in `risk_engine.calculate_checkpoint_risk(...)`.

## 13. Route-ranking algorithm

Strict **lexicographic** comparison (`route_scoring.py`):

1. Fewest **SEVERE** miles.
2. Fewest **HIGH** miles.
3. Lowest **distance-weighted average** risk (float tolerance `1e-6`).
4. Shortest **travel time**.

**Safety override:** any route with **zero NO-TRAVEL miles** outranks every
route containing NO-TRAVEL miles, *before* the four criteria are applied. If all
routes contain NO-TRAVEL segments, none is declared safe (they are still ranked,
but flagged as the "least-bad" option).

## 14. Weather sampling methodology

`checkpoint_service.py` builds cumulative distance/duration arrays from OSRM's
per-segment annotations, then interpolates checkpoint coordinates **along the
real geometry** at the chosen interval (origin and destination always included;
the final partial segment is preserved). Arrival time per checkpoint =
`departure + interpolated travel time`. If segment durations are missing, a
documented distance-proportional split of the total duration is used.

Route aggregation assigns each inter-checkpoint segment the risk of its
**downstream checkpoint**, guaranteeing per-category miles sum exactly to the
route distance. The average risk is distance-weighted.

## 15. Weather heatmap implementation

For each checkpoint the backend precomputes a **0–48h forecast matrix** (one
backend-authoritative risk classification per hour offset). The frontend slices
each selected route's real geometry into risk-colored segments
(`lib/geo.ts → buildRiskSegments`) using the matrix entry for the current slider
hour. Moving the slider re-reads the matrix — **no refetch** — and shows the
corridor at `departure + N hours`. Times outside the forecast window render as
unavailable.

## 16. Testing instructions

```bash
cd backend
pytest -q
```
57 tests cover: wind/rain/snow boundary matrix, load rules, hazard aggregation,
missing-data UNKNOWN handling, distance-weighted aggregation + partial final
segment, lexicographic ranking, NO-TRAVEL policy/override, checkpoint
interpolation + arrival times, duration fallback, unit conversions, and
timezone handling.

A live integration smoke-check (hits real APIs) is available:
```bash
python scripts_live_check.py
```

## 17. Deployment

### Backend (Render / Railway)
- Start command: `gunicorn config.wsgi:application` (see `backend/Procfile`).
- Set env vars from the table above; `DJANGO_DEBUG=False`,
  `DJANGO_ALLOWED_HOSTS=<your-host>`, `CORS_ALLOWED_ORIGINS=<frontend-url>`.
- No database/migrations required.
- Health check path: `/api/health/`.

### Frontend (Vercel / Netlify)
- Build command: `npm run build` · Output dir: `dist`.
- Set `VITE_API_BASE_URL=https://<your-backend-host>/api`.

The deployed app does not rely on localhost once `VITE_API_BASE_URL` and CORS
are configured.

## 20. Live navigation experience (frontend)

The frontend is a navigation-first app (not a dashboard). Flow:
**Welcome / location permission → Plan trip → Pick route → Live navigation →
Trip summary.**

- **Location:** browser Geolocation (`getCurrentPosition` + `watchPosition`)
  with outlier rejection, accuracy tiers, GPS-lost detection, and derived speed
  when the browser omits it. Manual entry is always available. A clearly
  labelled **"Simulate drive"** mode (never shown as live GPS) lets you demo the
  navigation without a device.
- **Map (MapLibre GL):** keyless CARTO raster basemap; 3 route lines (selected
  shows the weather heatmap, alternatives dashed); animated truck marker with
  heading rotation; **heading-up / north-up**, **2D / 3D** pitch, zoom, and a
  **Recenter** button; the camera follows the truck with 60 fps interpolation
  and releases follow when you pan.
- **Live progress:** map-matched position (actual GPS kept separate), cumulative
  distance travelled/remaining, % complete, ETA, next-checkpoint distance, and
  geometry-derived turn-by-turn instructions.
- **Weather awareness:** "Your journey ahead" timeline of upcoming checkpoints,
  contextual hazard alert cards (deduplicated, distance-triggered), the weather
  heatmap, and the 0–48h forecast slider with quick-selects — all from existing
  backend data (no new APIs, no backend changes).
- **Controls:** Start / Pause / Resume / End trip, with a trip summary.
- **Responsive:** desktop side panel; mobile bottom sheet.

Frontend architecture lives under `frontend/src/`:
`components/{navigation,weather,routes,dashboard}`, `hooks/`
(`useGeolocation`, `useRouteProgress`, `useWeatherAlerts`, `useSimulatedDrive`),
and `utils/` (`geoUtils`, `headingUtils`, `locationSmoothing`, `navInstructions`,
`weatherLayers`). The original Leaflet planning components remain in the repo but
are superseded by the navigation UI.

## 21. Driver-assistance features (Tier 1)

Six driver-assistance modules extend the navigation app, organized as sections
(desktop tab strip / mobile scroll nav) over the shared map. They are designed
to minimize external-API dependence — only POI discovery hits an external
service, and it is cached server-side and fetched on demand.

- **Rest & Stops** — truck parking, rest/service areas, and hotels/motels from
  OpenStreetMap, with distance-from-route, recommendations (long-journey /
  adverse-weather-ahead / nearest parking), filtering, Call / Navigate / Save.
- **Fuel Finder** — diesel stations + a **fuel-range planner** (fuel %, tank,
  MPG → estimated range vs remaining distance). Estimated range and tag-based
  diesel availability are clearly labelled as estimates/unverified.
- **Roadside Assistance** — a breakdown workflow (select problem → matching
  repair/tyre/parts providers) with Call (real `tel:` only) and Navigate. **No
  SOS / emergency broadcasting** — discovery and contact only. Honest notes where
  OSM lacks fine tagging (towing, battery).
- **Driver Safety** — fully client-side: driving-session tracking, continuous /
  total time, break logging & history, fatigue self-report, configurable rest
  reminders (snooze / complete). Framed as safety guidance, never compliance.
- **Road Reports** — community hazard reporting stored locally (localStorage):
  report with type/description/photo/GPS, view nearby reports, confirm / mark
  cleared, status (new → community-confirmed → expired) with per-type expiry.
- **My Trips** — saved stops and completed-trip history (local).
- **Offline** — online/offline detection; cached route, saved stops and contacts
  remain usable offline; live weather re-polling pauses; weather-freshness shown.

Data sources & honesty:
- POIs come from **OpenStreetMap via a cached Overpass proxy** (`/api/poi/`,
  keyless, server-cached ~1h, tried across mirrors). Missing tags render as
  "Not available / unverified"; nothing is fabricated. When all mirrors are
  temporarily down the API returns 503 and the UI says "try again shortly"
  (distinct from a genuinely empty area).

### Backend additions
- `routing/services/poi_service.py` + `GET /api/poi/?lat&lon&radius&categories`
  (no database; uses the existing cache). The weather-risk engine, route
  recommendation and response structures are unchanged (57 tests still pass).

### Known limitations
- Overpass public mirrors are rate-limited and occasionally return transient
  errors; results are cached and failures surface as "temporarily unavailable".
- Community hazard reports and saved data are **local to the device** (no
  cross-device sync without a backend + DB, intentionally omitted to stay
  key-free and privacy-friendly).
- Offline support covers in-memory/local data + status; a full service-worker
  PWA shell is a documented future enhancement.
- Towing/battery/electrical are not finely tagged in OSM, so those show general
  vehicle-repair providers with a clear note.

## 22. Dark theme, detours & mobile

- **Dark-blue theme** across the app with a keyless **dark basemap** (Esri Dark
  Gray Canvas), a **neon light-blue glowing route**, and a **navigating-truck
  cursor** (desktop). The dark palette is applied globally via CSS overrides so
  every panel/card is themed consistently.
- **Mid-trip detours without losing your destination:** tapping **Navigate** on
  any Rest / Fuel / Roadside place while driving opens a consent prompt
  ("Add X as a stop? … automatically continue to <destination> afterward"). On
  consent the app routes to the stop from your current position, shows a
  **"Detour → X · then <destination>"** banner, and **auto-resumes** to the
  original destination on arrival (or via **Resume**) — the driver never
  re-enters the destination. The main trip is never silently replaced.
- Service sections list the **nearest first** and plot all results on the map.
- **Mobile-friendly**: the map fills the screen, controls are touch-sized, and
  the panel becomes a bottom sheet with a scrollable section bar.

## License / attribution
Routing © OSRM · Geocoding © Nominatim/OpenStreetMap · Weather © Open-Meteo ·
POIs © OpenStreetMap/Overpass · Basemap © Esri/OSM · Map data © OpenStreetMap.
