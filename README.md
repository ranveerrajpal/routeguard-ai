# RouteGuard AI — Weather‑Aware Truck Routing

RouteGuard AI is a full‑stack, weather‑aware truck‑navigation and driver‑safety platform. It plans routes between two points, samples the weather **along the route at the time the truck is predicted to be there**, scores each stretch of road for a loaded truck, and recommends the safest route using a strict, trucking‑specific priority order. It then provides live turn‑by‑turn navigation (real GPS or a built‑in simulator) with automatic rerouting, points of interest, and voice guidance — tuned to work well on both desktop and mobile browsers.

- **Live app (frontend):** https://routeguard-ai-psi.vercel.app
- **Live API (backend):** https://routeguard-ai-x1ii.onrender.com/api/health/

---

## Table of contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Tech stack & frameworks](#tech-stack--frameworks)
4. [Core logic & constraints](#core-logic--constraints)
   - [Routing](#1-routing-osrm)
   - [Checkpoints & arrival‑time ETA](#2-checkpoints--arrival-time-eta)
   - [Weather](#3-weather-open-meteo)
   - [Risk engine](#4-risk-engine)
   - [Route recommendation](#5-route-recommendation-the-core-constraint)
   - [Geocoding](#6-geocoding)
   - [Points of interest](#7-points-of-interest-overpass)
5. [API reference](#api-reference)
6. [Frontend UX — desktop vs mobile](#frontend-ux--desktop-vs-mobile)
7. [Extra features](#extra-features)
8. [Local development](#local-development)
9. [Deployment](#deployment)
10. [Testing](#testing)
11. [Project structure](#project-structure)
12. [Data sources & attribution](#data-sources--attribution)
13. [Limitations](#limitations)

---

## Overview

A driver enters a start and destination (or uses live GPS), a truck load weight, a departure time, and a sampling interval. RouteGuard AI then:

1. Fetches up to **three genuinely distinct routes** from OSRM.
2. Breaks each route into **checkpoints** every *N* miles and computes a realistic **arrival time** at each checkpoint using per‑segment road speeds.
3. Pulls the **forecast for each checkpoint at its arrival time** from Open‑Meteo.
4. Classifies every checkpoint into a **risk level** (LOW → NO‑TRAVEL) using exact wind/rain/snow thresholds and the truck's load weight.
5. Aggregates risk per route (distance‑weighted) and **recommends the safest route** with a transparent, lexicographic priority.
6. Drives the trip with **live turn‑by‑turn navigation**, automatic **off‑route rerouting**, POIs, a weather heat‑map, and **voice guidance**.

The backend is **stateless** — there is no database. Every request is computed on demand from public mapping/weather providers.

---

## Architecture

```
┌──────────────────────────────┐        HTTPS/JSON        ┌───────────────────────────────┐
│   Frontend (Vercel)          │  ───────────────────────▶ │   Backend API (Render)        │
│   React + TS + Vite          │                           │   Django REST Framework       │
│   MapLibre GL  ·  Tailwind   │  ◀─────────────────────── │   (stateless, no database)    │
│   Framer Motion              │                           │                               │
└──────────────────────────────┘                           │   Services:                   │
                                                            │   routing · weather · risk    │
                                                            │   scoring · geocoding · poi   │
                                                            └───────────────┬───────────────┘
                                                                            │
                                            ┌───────────────────────────────┼─────────────────────────────┐
                                            ▼                               ▼                             ▼
                                      OSRM (routes)              Open‑Meteo (weather +           Overpass (POIs)
                                                                  geocoding)
```

- The **frontend** is a single‑page app served statically by Vercel.
- The **backend** is a thin, cache‑friendly proxy + computation layer over OSRM, Open‑Meteo and Overpass. It holds no user data and needs no DB.

---

## Tech stack & frameworks

**Frontend**
- **React 18 + TypeScript** (Vite build)
- **MapLibre GL JS** — vector map, custom top‑down truck marker, route/POI/heat‑map layers (keyless Esri dark basemap tiles)
- **Tailwind CSS** — dark‑blue theme
- **Framer Motion** — animated, draggable mobile bottom sheet
- **Web Speech API** — voice turn‑by‑turn
- **Geolocation API** — live GPS

**Backend**
- **Python 3.11 · Django 5 · Django REST Framework**
- **gunicorn** (production server)
- **requests** (upstream HTTP)
- **pytest** (57 tests)
- Stateless — `DATABASES = {}`

**External services** (all keyless)
- **OSRM** — routing (`router.project-osrm.org`)
- **Open‑Meteo** — weather forecast + geocoding
- **Overpass API** — OpenStreetMap POIs (fuel, rest stops, repair, parking)

---

## Core logic & constraints

### 1. Routing (OSRM)

- Requests native OSRM **alternatives**, then **deduplicates** near‑identical geometries.
- If fewer than three *distinct* routes are returned (common on short trips), a documented **waypoint fallback** inserts perpendicular via‑points at growing offsets and validates each candidate (status OK, distinct, not an absurd >2.5× detour) — never fabricating geometry.
- Routes include full geometry, **per‑segment distance+duration annotations**, and **turn‑by‑turn steps** (type, modifier, roundabout exit number, street name).
- **Fast reroute mode** (`fast=true`) requests a single best route (no alternatives, no waypoint fallback, smaller weather fetch) so mid‑trip reroutes return in ~1–2 s instead of ~6 s.

### 2. Checkpoints & arrival‑time ETA

- Each route is sampled into checkpoints every *N* miles (10 / 25 / 50, user‑selectable).
- Arrival time at each checkpoint is computed from **per‑segment durations** (variable road speed), not a flat average — so a checkpoint in slow mountain terrain is timed differently from one on a highway.

### 3. Weather (Open‑Meteo)

- One **batched** forecast request covers all checkpoints of all routes.
- Values are **normalized** before risk classification: wind km/h → **mph**, precipitation mm → **in**, snow cm → **in**.
- Hourly precipitation **accumulation** is converted to an **intensity rate** (in/hr).
- A **48‑hour forecast matrix** per checkpoint powers the on‑map weather time‑slider.

### 4. Risk engine

The single source of truth for turning normalized weather + load into a risk level. Thresholds are exact, including boundary conditions (see `backend/routing/tests/test_risk_engine.py`).

**Per‑hazard classification**

| Level | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
|---|---|---|---|
| LOW | `< 25` | `< 0.10` | `< 0.5` |
| MODERATE | `25 – <35` | `0.10 – 0.25` | `0.5 – 1.0` |
| HIGH | `35 – <45` | `>0.25 – 0.50` | `>1.0 – 2.0` |
| SEVERE | `45 – <55` | `>0.50 – 1.00` | `>2.0 – 3.0` |
| NO‑TRAVEL | `≥ 55` | `> 1.00` | `> 3.0` |

**Combination rules**
- **Base risk = the single worst hazard** (wind/rain/snow are never averaged).
- **Load‑based wind upgrades** (strict `>` so exactly 30,000 / 40,000 lb do *not* upgrade):
  - Wind `≥ 55` mph → **NO‑TRAVEL** for every truck.
  - Wind SEVERE (45–54) **and** load `> 30,000` lb → **NO‑TRAVEL**.
  - Wind HIGH (35–44) **and** load `> 40,000` lb → **SEVERE**.
- **UNKNOWN ≠ LOW:** if any weather value is missing, the checkpoint is `UNKNOWN` and is never silently treated as safe. Severity scale: LOW 0 · MODERATE 1 · HIGH 2 · SEVERE 3 · NO‑TRAVEL 4.

### 5. Route recommendation (the core constraint)

Routes are ranked with a **strict lexicographic priority** — each criterion only breaks ties left by the one above it — with a safety gate on top:

> **Safety override:** any route containing **zero NO‑TRAVEL miles** ranks ahead of any route that contains a NO‑TRAVEL segment.
>
> 1. **Fewest SEVERE miles**
> 2. **Fewest HIGH miles**
> 3. **Lowest distance‑weighted average risk**
> 4. **Shortest travel time**

Design notes that make this correct for a loaded truck:
- Exposure is measured in **miles**, not checkpoint count. Each segment between two checkpoints is assigned its **downstream** checkpoint's risk, so per‑category miles sum exactly to the route distance.
- The average is **distance‑weighted**, so a short violent stretch is not diluted by many calm miles (and the moderate/low mix is captured here rather than needing a separate rule).
- All three risk criteria sit **above** travel time — safety dominates efficiency.
- The recommendation text states *which* tier decided the winner over the runner‑up, so the ranking is transparent.

### 6. Geocoding

- Uses the **Open‑Meteo geocoding API** for place search / autocomplete. The public **Nominatim** server rate‑limits and blocks datacenter IPs (returning non‑JSON), which makes it unreliable from a deployed backend; Open‑Meteo is keyless, has no User‑Agent policy, doesn't block server IPs, and supports prefix matching — ideal for type‑ahead.
- Raw `lat,lon` input is accepted directly with **no network call**. Full `"Name, Region, Country"` labels fall back to the first segment if needed.

### 7. Points of interest (Overpass)

- Fuel, truck parking, rest/accommodation and repair POIs come from the **Overpass API** over OpenStreetMap data.
- Uses a dedicated User‑Agent (some mirrors reject browser‑like UAs), a **multi‑mirror** list with retry, detection of empty/"remark" responses, and keeps trying until a non‑empty result is found. Fields that OSM doesn't provide are shown as **"Not available"** — never fabricated.

---

## API reference

Base path: `/api`

| Method | Endpoint | Purpose |
|---|---|---|
| `GET`  | `/health/` | Liveness + which providers are configured |
| `GET`  | `/geocode/autocomplete/?q=` | Place suggestions for type‑ahead |
| `POST` | `/routes/analyze/` | Core analysis: routes + checkpoints + weather + risk + recommendation |
| `GET`  | `/poi/?lat=&lon=&category=` | Nearby POIs (fuel / parking / repair / accommodation) |
| `GET`  | `/weather/forecast/?lat=&lon=&departure_datetime=&hours=` | Point forecast for the time slider |

**`POST /routes/analyze/`** request body:

```json
{
  "origin": "39.7392,-104.9903",
  "destination": "Boulder, Colorado, United States",
  "departure_datetime": "2026-12-23T18:00:00Z",
  "load_weight": 35000,
  "load_unit": "lb",
  "sampling_interval_miles": 25,
  "fast": false
}
```

`origin`/`destination` accept a `lat,lon` string or a place name. `fast: true` returns a single best route (used for mid‑trip reroutes).

---

## Frontend UX — desktop vs mobile

The app detects viewport width and renders two tailored layouts from the same component tree.

### Desktop

- **Left side panel** holds everything: the trip planner (From/To with autocomplete, departure, load weight/unit, sampling interval), route comparison + recommendation, and the service panels (fuel, rest stops, roadside, reports, safety, trips).
- **Full‑bleed map** fills the rest, with a floating **search bar** and a **map‑control stack** (zoom, compass/north‑up, 2D/3D pitch, weather heat‑map, checkpoints) top‑right.
- The header (brand + GPS/trip status) is always visible.

### Mobile

The mobile layout was rebuilt specifically for phone browsers:

- **Opens clean:** full map + a single **search bar**; the panel sits as a small **peek** at the bottom. Nothing overlaps.
- **Draggable bottom sheet** (peek / half / full) built on Framer Motion:
  - **Section tabs are pinned** under the drag handle — they scroll **horizontally** on their own and don't scroll away with the body.
  - **Opaque** sheet (no `backdrop-blur`) so the map sits cleanly behind it and dragging is smooth (blur forced a repaint every frame). The snaps array is a stable reference so frequent re‑renders during simulation don't fight the drag.
  - **Tap the handle** to toggle open/closed; **tap a tab** to open the sheet to its content.
  - **Auto‑expands** when routes are found; **auto‑collapses** when navigation starts or a wrong turn is simulated, so the map takes over.
- **Search & typing:** live suggestions; inputs are forced to **≥16 px** so iOS Safari never auto‑zooms on focus; **safe‑area insets** keep the bar clear of the status bar / notch.
- **Map controls** sit below the search bar and **hide** while searching or when the sheet is expanded, so nothing overlaps the content. Zoom buttons drive the **follow‑camera zoom** while navigating (the truck stays centered); pinch‑to‑zoom drops follow for free panning with a Recenter button.
- **During navigation**, the header chips are hidden — only the **turn‑by‑turn banner** stays at the top. Voice guidance is **on by default**.

---

## Extra features

- **Simulated drive** — a built‑in simulator animates the truck along the selected route (useful without real GPS, and for demos). Runs at a comfortable, readable speed.
- **Simulate wrong turn** — deliberately veers the truck off‑route to demonstrate **automatic rerouting**; the sheet collapses so the deviation and the new route are clearly visible on the map.
- **Automatic off‑route rerouting** — detects sustained deviation and re‑plans from the current position using fast single‑route mode; switching **Simulate → Live GPS** reroutes immediately.
- **Turn‑by‑turn** with roundabout exit numbers, a named destination pin, on‑screen miles‑remaining + ETA, and a top‑down truck marker that animates smoothly *along* the route (rotation aligned to the map).
- **Voice guidance** (Web Speech API), on by default, speaking only during active navigation.
- **Weather heat‑map + checkpoint markers** and a **0–48 h time slider** to preview how risk along the corridor changes by departure time.
- **POIs** — fuel (with diesel/truck‑access flags), rest stops & parking, roadside repair, each with distance‑from‑route, call/navigate/save actions.
- **Hazard reports**, **saved stops**, **trip history**, and **rest‑break reminders**.
- **Offline handling** — cached route/info remains available; live weather pauses with a banner.

---

## Local development

**Prerequisites:** Node 18+, Python 3.11.

**Backend**
```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate   ·   macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
python manage.py runserver 0.0.0.0:8000
```

**Frontend**
```bash
cd frontend
npm install
# Optional: point at a non-default backend
#   echo "VITE_API_BASE_URL=http://localhost:8000/api" > .env
npm run dev   # http://localhost:5173
```

The frontend defaults to `http://localhost:8000/api` when `VITE_API_BASE_URL` is unset.

---

## Deployment

The app deploys as **backend → Render**, **frontend → Vercel**, from one GitHub repo. (Supabase is **not** used — it only hosts Postgres/auth/edge functions and can't run Django; this backend is stateless and needs no database.)

**Backend on Render** — a free Web Service (root `backend`):
- Build: `pip install -r requirements.txt`
- Start: `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --workers 3 --timeout 120`
- Health check: `/api/health/`

**Backend environment variables**

| Variable | Example / note |
|---|---|
| `DJANGO_SECRET_KEY` | long random string |
| `DJANGO_DEBUG` | `False` |
| `DJANGO_ALLOWED_HOSTS` | `.onrender.com` (leading‑dot wildcard) |
| `CORS_ALLOWED_ORIGINS` | the deployed frontend origin, e.g. `https://routeguard-ai-psi.vercel.app` |
| `OSRM_BASE_URL` | optional override |
| `OPEN_METEO_GEOCODING_URL` | optional override |
| `HTTP_TIMEOUT` | optional (seconds) |

**Frontend on Vercel** — import the repo, set **Root Directory = `frontend`** (Vite auto‑detected), and set:

| Variable | Value |
|---|---|
| `VITE_API_BASE_URL` | `https://<your-render-host>/api` |

**Always‑on (free):** Render's free tier sleeps after ~15 min idle (≈50 s cold start). A free **UptimeRobot** monitor pinging `/api/health/` every 5 minutes keeps it awake within the free 750 hrs/month for a single service.

Every push to `main` auto‑redeploys both services.

---

## Testing

```bash
cd backend && ./venv/Scripts/python.exe -m pytest -q   # 57 tests
```

The suite covers the risk‑engine boundary matrix, checkpoint timing, and the route‑scoring/recommendation logic.

---

## Project structure

```
routeguard-ai/
├── backend/
│   ├── config/                 # Django settings, urls, wsgi
│   ├── routing/
│   │   ├── services/
│   │   │   ├── routing_service.py     # OSRM + waypoint fallback
│   │   │   ├── checkpoint_service.py  # sampling + arrival-time ETA
│   │   │   ├── weather_service.py     # Open-Meteo, normalization
│   │   │   ├── risk_engine.py         # thresholds + load rules
│   │   │   ├── route_scoring.py       # aggregation + recommendation
│   │   │   ├── geocoding_service.py   # Open-Meteo geocoding
│   │   │   └── poi_service.py         # Overpass POIs
│   │   ├── tests/                     # pytest suite
│   │   ├── serializers.py · views.py · urls.py
│   ├── Procfile · runtime.txt · requirements.txt
│   └── render.yaml
└── frontend/
    └── src/
        ├── App.tsx                    # layout + navigation state machine
        ├── components/                # map, navigation, dashboard, sections, shell…
        ├── hooks/                     # geolocation, simulated drive, route progress, voice…
        ├── lib/ · utils/ · services/
```

---

## Data sources & attribution

- Routing: **OSRM** / OpenStreetMap.
- Weather & geocoding: **Open‑Meteo**.
- POIs & map data: **OpenStreetMap** via the **Overpass API**; basemap tiles © Esri, HERE, Garmin, OpenStreetMap contributors.

## Limitations

- Uses public, keyless demo endpoints (OSRM/Overpass): fine for demos, but rate‑limited and best‑effort. POI lists come from free OSM mirrors and can be slow or sparse.
- POI attributes reflect OSM tags, not live inventory (e.g. diesel availability is an OSM flag, not a real‑time price/stock feed).
- Risk classification is based on forecast data at predicted arrival times; forecasts carry inherent uncertainty.
