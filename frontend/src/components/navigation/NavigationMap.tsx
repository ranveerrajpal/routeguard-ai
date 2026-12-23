import { useEffect, useRef } from "react";
import maplibregl, { Map as MLMap, Marker, type StyleSpecification } from "maplibre-gl";
import type { Route } from "../../lib/types";
import { RISK_LABELS } from "../../lib/risk";
import { POI_COLORS } from "../../lib/mapColors";
import { smoothHeading, angleDiff, normalizeAngle } from "../../utils/headingUtils";
import { cumulativeMeters, interpolateAlong, bearing, type LngLat } from "../../utils/geoUtils";
import {
  buildHeatmapFC,
  buildCheckpointsFC,
  routeLineFC,
} from "../../utils/weatherLayers";
import type { FeatureCollection } from "geojson";

export interface TruckTarget {
  lng: number;
  lat: number;
  heading: number;
  /** Distance travelled along the selected route (m). When present, the truck
   *  is animated ALONG the route geometry so it always stays on the line. */
  distanceAlongM?: number;
}

interface Props {
  routes: Route[];
  selectedRouteId: string;
  hourOffset: number;
  target: TruckTarget | null; // updates at GPS/sim cadence (~1-5 Hz)
  follow: boolean;
  orientation: "north" | "heading";
  pitch: number;
  showHeatmap: boolean;
  showCheckpoints: boolean;
  origin: [number, number];
  destination: [number, number];
  originLabel?: string;
  originIsCurrent?: boolean; // true = live/current location (blue dot); false = a manual start (labeled pin)
  destinationLabel?: string;
  navigating?: boolean;
  navZoom?: number;
  poiData?: FeatureCollection | null;
  hazardData?: FeatureCollection | null;
  selectedPoiId?: string | null;
  onSelectRoute: (id: string) => void;
  onUserInteract: () => void;
  onPoiSelect?: (id: string) => void;
  onMapReady?: (map: MLMap) => void;
}


// Keyless dark basemap: Esri "Dark Gray Canvas" (base + labels reference).
// Keyless and widely used; gives the dark-blue themed look with readable labels.
const BASE_STYLE: StyleSpecification = {
  version: 8,
  // Keyless glyphs so cluster-count labels can render.
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    darkbase: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 16,
      attribution: "Esri, HERE, Garmin, © OpenStreetMap contributors",
    },
    darkref: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 16,
    },
  },
  layers: [
    // Tint the base slightly blue to match the dark-blue theme.
    {
      id: "darkbase",
      type: "raster",
      source: "darkbase",
      paint: { "raster-hue-rotate": 8, "raster-saturation": 0.15 },
    },
    { id: "darkref", type: "raster", source: "darkref" },
  ],
};

const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };

// Custom top-down truck drawn pointing straight "up" (north) at 0°, so it
// rotates cleanly to the travel heading at any angle (like Google Maps) — no
// offset needed.
export const TRUCK_ANGLE_OFFSET = 0;

function truckElement(): HTMLDivElement {
  // The marker element itself is the sized, centered truck — no 0x0 wrapper, so
  // MapLibre's center anchor puts the truck exactly on the point (on the line).
  const inner = document.createElement("div");
  inner.className = "truck-marker";
  // Bird's-eye truck: cab + windshield + headlights clearly mark the FRONT
  // (top), a cargo trailer behind, wheels on the sides. Reads correctly at every
  // rotation and lies flat on the road under the 3D camera.
  inner.innerHTML = `
    <div class="truck-pulse"></div>
    <svg width="46" height="46" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="rgTruck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#38bdf8"/>
          <stop offset="1" stop-color="#1d4ed8"/>
        </linearGradient>
      </defs>
      <ellipse cx="24" cy="26" rx="11.5" ry="15" fill="rgba(2,6,23,0.3)"/>
      <g fill="#0b1220">
        <rect x="12.5" y="15" width="3.6" height="7" rx="1.8"/>
        <rect x="31.9" y="15" width="3.6" height="7" rx="1.8"/>
        <rect x="12.5" y="28" width="3.6" height="7" rx="1.8"/>
        <rect x="31.9" y="28" width="3.6" height="7" rx="1.8"/>
      </g>
      <rect x="14.5" y="6.5" width="19" height="35" rx="5" fill="url(#rgTruck)" stroke="#ffffff" stroke-width="2.2"/>
      <path d="M18.6 9 h10.8 a1 1 0 0 1 0.98 1.2 l-0.8 3.6 a1 1 0 0 1 -0.98 0.8 h-8.2 a1 1 0 0 1 -0.98 -0.8 l-0.8 -3.6 a1 1 0 0 1 0.98 -1.2 z" fill="#bfdbfe"/>
      <circle cx="18.8" cy="8.5" r="1.15" fill="#fde68a"/>
      <circle cx="29.2" cy="8.5" r="1.15" fill="#fde68a"/>
      <rect x="16.5" y="22.5" width="15" height="1.6" rx="0.8" fill="#0b2a63" opacity="0.5"/>
    </svg>`;
  return inner;
}

export default function NavigationMap(props: Props) {
  const {
    routes,
    selectedRouteId,
    hourOffset,
    target,
    follow,
    orientation,
    pitch,
    showHeatmap,
    showCheckpoints,
    origin,
    destination,
    originLabel,
    originIsCurrent,
    destinationLabel,
    navigating,
    navZoom = 16,
    poiData,
    hazardData,
    selectedPoiId,
    onSelectRoute,
    onUserInteract,
    onPoiSelect,
    onMapReady,
  } = props;

  const onPoiSelectRef = useRef(onPoiSelect);
  onPoiSelectRef.current = onPoiSelect;

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const truckRef = useRef<{ marker: Marker } | null>(null);
  const originDotRef = useRef<Marker | null>(null);
  const originPinRef = useRef<Marker | null>(null);
  const destPinRef = useRef<Marker | null>(null);
  // Selected-route geometry + the smoothed distance-along used to keep the
  // truck exactly on the line while it moves.
  const routeGeomRef = useRef<{ coords: LngLat[]; cum: number[] } | null>(null);
  const animDistRef = useRef<number | null>(null);

  // Live values read by the animation loop (avoid re-subscribing per frame).
  const targetRef = useRef<TruckTarget | null>(null);
  const animRef = useRef<TruckTarget | null>(null);
  const followRef = useRef(follow);
  const orientRef = useRef(orientation);
  const pitchRef = useRef(pitch);
  const zoomRef = useRef(navZoom);
  useEffect(() => void (targetRef.current = target), [target]);
  useEffect(() => void (followRef.current = follow), [follow]);
  useEffect(() => void (orientRef.current = orientation), [orientation]);
  useEffect(() => void (pitchRef.current = pitch), [pitch]);
  useEffect(() => void (zoomRef.current = navZoom), [navZoom]);

  // ---- init map once ----
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASE_STYLE,
      center: origin,
      zoom: 6,
      attributionControl: { compact: true },
      dragRotate: true,
      pitchWithRotate: true,
    });
    mapRef.current = map;
    // No built-in NavigationControl: the app's own MapControls handle zoom/
    // compass/pitch (and route zoom through the follow camera while navigating).

    map.on("load", () => {
      readyRef.current = true;

      map.addSource("alt-routes", { type: "geojson", data: EMPTY });
      map.addLayer({
        id: "alt-routes",
        type: "line",
        source: "alt-routes",
        paint: {
          "line-color": "#94a3b8",
          "line-width": 5,
          "line-opacity": 0.55,
          "line-dasharray": [2, 1.5],
        },
      });

      map.addSource("heat", { type: "geojson", data: EMPTY });
      // Neon glow underlay for that premium "lit route" look.
      map.addLayer({
        id: "heat-glow",
        type: "line",
        source: "heat",
        paint: {
          "line-color": "#38bdf8",
          "line-width": 18,
          "line-blur": 12,
          "line-opacity": 0.45,
        },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      // Dark casing so the line reads cleanly on the dark map.
      map.addLayer({
        id: "heat-casing",
        type: "line",
        source: "heat",
        paint: { "line-color": "#0b1220", "line-width": 10, "line-opacity": 0.95 },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "heat",
        type: "line",
        source: "heat",
        paint: { "line-color": ["get", "color"], "line-width": 6 },
        layout: { "line-cap": "round", "line-join": "round" },
      });

      map.addSource("cps", { type: "geojson", data: EMPTY });
      map.addLayer({
        id: "cps",
        type: "circle",
        source: "cps",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 4, 12, 7],
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#fff",
          "circle-stroke-width": 2,
        },
      });

      // ---- Service POIs (clustered for performance + clutter reduction) ----
      map.addSource("pois", {
        type: "geojson",
        data: EMPTY,
        cluster: true,
        clusterRadius: 48,
        clusterMaxZoom: 13,
      });
      // Cluster bubbles (sized by count).
      map.addLayer({
        id: "poi-clusters",
        type: "circle",
        source: "pois",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#0ea5e9",
          "circle-opacity": 0.9,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
          "circle-radius": ["step", ["get", "point_count"], 15, 10, 20, 30, 26],
        },
      });
      map.addLayer({
        id: "poi-cluster-count",
        type: "symbol",
        source: "pois",
        filter: ["has", "point_count"],
        layout: {
          "text-field": ["get", "point_count_abbreviated"],
          "text-font": ["Open Sans Regular"],
          "text-size": 12,
        },
        paint: { "text-color": "#ffffff" },
      });
      // Individual (unclustered) POIs.
      map.addLayer({
        id: "pois",
        type: "circle",
        source: "pois",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 5, 14, 8],
          "circle-color": [
            "match",
            ["get", "category"],
            "fuel", POI_COLORS.fuel,
            "truck_parking", POI_COLORS.truck_parking,
            "accommodation", POI_COLORS.accommodation,
            "repair", POI_COLORS.repair,
            "#64748b",
          ],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });
      // Click a cluster to zoom in and expand it.
      map.on("click", "poi-clusters", (e) => {
        const f = map.queryRenderedFeatures(e.point, { layers: ["poi-clusters"] })[0];
        const clusterId = f?.properties?.cluster_id;
        const src = map.getSource("pois") as maplibregl.GeoJSONSource;
        if (clusterId == null || !src) return;
        src.getClusterExpansionZoom(clusterId).then((zoom) => {
          map.easeTo({ center: (f.geometry as any).coordinates, zoom: zoom + 0.3, duration: 500 });
        });
      });
      map.on("click", "pois", (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (id) onPoiSelectRef.current?.(String(id));
      });
      for (const l of ["pois", "poi-clusters"]) {
        map.on("mouseenter", l, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", l, () => (map.getCanvas().style.cursor = ""));
      }

      // ---- Community road hazards ----
      map.addSource("hazards", { type: "geojson", data: EMPTY });
      map.addLayer({
        id: "hazards",
        type: "circle",
        source: "hazards",
        paint: {
          "circle-radius": 8,
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
          "circle-opacity": 0.9,
        },
      });
      const hazPopup = new maplibregl.Popup({ closeButton: true, offset: 12 });
      map.on("click", "hazards", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as any;
        hazPopup
          .setLngLat((f.geometry as any).coordinates)
          .setHTML(
            `<div style="font:12px sans-serif;max-width:200px"><b>${p.label}</b><br/>${
              p.description || ""
            }<br/><span style="color:#64748b">${p.statusLabel} · ${p.age}</span></div>`
          )
          .addTo(map);
      });
      map.on("mouseenter", "hazards", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "hazards", () => (map.getCanvas().style.cursor = ""));

      // Current-location blue dot (used when the start is your live location).
      const dotEl = document.createElement("div");
      dotEl.className = "loc-dot";
      dotEl.innerHTML = `<span class="loc-dot-ring"></span><span class="loc-dot-core"></span>`;
      originDotRef.current = new maplibregl.Marker({ element: dotEl, anchor: "center" }).setLngLat(
        origin
      );

      // Labeled start pin (used when the start is a manually-entered place).
      const startEl = document.createElement("div");
      startEl.className = "start-marker";
      startEl.innerHTML = `<span class="start-label"></span><span class="start-pin"></span>`;
      originPinRef.current = new maplibregl.Marker({ element: startEl, anchor: "bottom" }).setLngLat(
        origin
      );

      // Destination pin with the place NAME (shown once a destination is set).
      const pinEl = document.createElement("div");
      pinEl.className = "dest-marker";
      pinEl.innerHTML = `<span class="dest-label"></span><span class="dest-pin"></span>`;
      destPinRef.current = new maplibregl.Marker({ element: pinEl, anchor: "bottom" }).setLngLat(
        destination
      );

      truckRef.current = {
        // Align rotation + pitch to the MAP (not the screen) so the truck
        // always rides along the road and lies flat on the pitched 3D camera —
        // no more "sideways" look in heading-up mode.
        marker: new maplibregl.Marker({
          element: truckElement(),
          anchor: "center",
          // Rotate AND lie flat with the map so the top-down truck sits on the
          // road and points along it at every heading — exactly like Google Maps.
          rotationAlignment: "map",
          pitchAlignment: "map",
        }).setLngLat(origin), // initial position so addTo() never sees an empty lngLat
      };

      // Interactions.
      map.on("click", "alt-routes", (e) => {
        const id = e.features?.[0]?.properties?.routeId;
        if (id) onSelectRoute(String(id));
      });
      map.on("mouseenter", "alt-routes", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "alt-routes", () => (map.getCanvas().style.cursor = ""));

      const popup = new maplibregl.Popup({ closeButton: true, offset: 12 });
      map.on("click", "cps", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as any;
        popup
          .setLngLat((f.geometry as any).coordinates)
          .setHTML(
            `<div style="font:12px sans-serif;padding:2px 4px"><b>Checkpoint ${p.index}</b><br/>Risk: <b style="color:${p.color}">${RISK_LABELS[p.risk as keyof typeof RISK_LABELS] || p.risk}</b></div>`
          )
          .addTo(map);
      });
      map.on("mouseenter", "cps", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "cps", () => (map.getCanvas().style.cursor = ""));

      // Manual interaction disables follow.
      const userMoved = (e: any) => {
        if (e.originalEvent) onUserInteract();
      };
      map.on("dragstart", userMoved);
      map.on("rotatestart", userMoved);
      map.on("zoomstart", userMoved);

      // Animation loop (60 fps marker + camera smoothing).
      const loop = () => {
        const tgt = targetRef.current;
        if (tgt && truckRef.current) {
          if (!animRef.current) animRef.current = { ...tgt };
          const a = animRef.current;
          const geom = routeGeomRef.current;

          if (tgt.distanceAlongM != null && geom && geom.coords.length > 1) {
            // ON-ROUTE: smooth the distance travelled ALONG the route and place
            // the truck at that point on the real geometry — so it is always
            // exactly on the line (never cutting across curves).
            if (animDistRef.current == null) animDistRef.current = tgt.distanceAlongM;
            const d = animDistRef.current;
            // Snap instantly on a big jump (source switch / reroute).
            if (Math.abs(tgt.distanceAlongM - d) > 1600) {
              animDistRef.current = tgt.distanceAlongM;
            } else {
              animDistRef.current = d + (tgt.distanceAlongM - d) * 0.2;
            }
            const total = geom.cum[geom.cum.length - 1];
            const dd = Math.max(0, Math.min(total, animDistRef.current));
            const pos = interpolateAlong(geom.coords, geom.cum, dd);
            const ahead = interpolateAlong(geom.coords, geom.cum, Math.min(total, dd + 15));
            a.lng = pos[0];
            a.lat = pos[1];
            a.heading = bearing(pos, ahead);
          } else {
            // OFF-ROUTE / no route distance: smooth the raw position. Large jump
            // (sim <-> live GPS) snaps instantly instead of drifting.
            animDistRef.current = null;
            const far =
              Math.abs(tgt.lng - a.lng) > 0.01 || Math.abs(tgt.lat - a.lat) > 0.01;
            if (far) {
              a.lng = tgt.lng;
              a.lat = tgt.lat;
              a.heading = tgt.heading;
              if (followRef.current) map.jumpTo({ center: [a.lng, a.lat] });
            } else {
              a.lng += (tgt.lng - a.lng) * 0.2;
              a.lat += (tgt.lat - a.lat) * 0.2;
              a.heading = smoothHeading(a.heading, tgt.heading, 0.2, 0.5);
            }
          }
          truckRef.current.marker.setLngLat([a.lng, a.lat]);
          truckRef.current.marker.setRotation(a.heading + TRUCK_ANGLE_OFFSET);

          if (followRef.current) {
            // The loop is the sole camera controller while following: it lerps
            // center, zoom, pitch and bearing toward their targets each frame
            // (one jumpTo, no competing easeTo to get interrupted). This yields
            // a smooth close-up, Google-Maps-style follow camera.
            const c = map.getCenter();
            const curZoom = map.getZoom();
            const curPitch = map.getPitch();
            const curBearing = map.getBearing();
            const targetBearing = orientRef.current === "heading" ? a.heading : 0;
            const el = map.getContainer();
            map.jumpTo({
              center: [c.lng + (a.lng - c.lng) * 0.28, c.lat + (a.lat - c.lat) * 0.28],
              zoom: curZoom + (zoomRef.current - curZoom) * 0.12,
              pitch: curPitch + (pitchRef.current - curPitch) * 0.12,
              bearing: normalizeAngle(
                curBearing + angleDiff(curBearing, targetBearing) * 0.2
              ),
              padding: {
                top: Math.round(el.clientHeight * 0.42),
                bottom: 20,
                left: el.clientWidth >= 1024 ? 380 : 0,
                right: 0,
              },
            });
          }
        }
        rafId.current = requestAnimationFrame(loop);
      };
      const rafId = { current: requestAnimationFrame(loop) };
      map.once("remove", () => cancelAnimationFrame(rafId.current));

      onMapReady?.(map);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      readyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Attach/detach truck marker depending on whether we have a target.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !truckRef.current) return;
    if (target) truckRef.current.marker.addTo(map);
    else truckRef.current.marker.remove();
  }, [target]);

  // ---- update data layers ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const selected = routes.find((r) => r.id === selectedRouteId) || routes[0];
    if (!selected) return;

    const alt: FeatureCollection = {
      type: "FeatureCollection",
      features: routes
        .filter((r) => r.id !== selected.id)
        .flatMap((r) => routeLineFC(r).features),
    };
    (map.getSource("alt-routes") as maplibregl.GeoJSONSource)?.setData(alt);
    (map.getSource("heat") as maplibregl.GeoJSONSource)?.setData(
      showHeatmap ? buildHeatmapFC(selected, hourOffset) : routeLineFC(selected)
    );
    (map.getSource("cps") as maplibregl.GeoJSONSource)?.setData(
      showCheckpoints ? buildCheckpointsFC(selected, hourOffset) : EMPTY
    );
    // When heatmap is off, draw the selected route as a solid blue line.
    map.setPaintProperty(
      "heat",
      "line-color",
      showHeatmap ? ["get", "color"] : "#38bdf8"
    );
    map.setLayoutProperty("cps", "visibility", showCheckpoints ? "visible" : "none");
  }, [routes, selectedRouteId, hourOffset, showHeatmap, showCheckpoints]);

  // Current-location dot + destination pin: positions & visibility.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    // Origin: a blue "current location" dot, OR a labeled start pin for a
    // manually-entered start.
    if (originDotRef.current) {
      originDotRef.current.setLngLat(origin);
      // Blue dot only when the start is your live location, and not while
      // navigating (the moving truck is your position then).
      if (originIsCurrent && !navigating) originDotRef.current.addTo(map);
      else originDotRef.current.remove();
    }
    if (originPinRef.current) {
      originPinRef.current.setLngLat(origin);
      const sl = originPinRef.current.getElement().querySelector(".start-label");
      if (sl) sl.textContent = originLabel || "Start";
      if (!originIsCurrent) originPinRef.current.addTo(map);
      else originPinRef.current.remove();
    }
    if (destPinRef.current) {
      destPinRef.current.setLngLat(destination);
      const labelEl = destPinRef.current.getElement().querySelector(".dest-label");
      if (labelEl) labelEl.textContent = destinationLabel || "Destination";
      const hasDest =
        Math.abs(origin[0] - destination[0]) > 1e-5 ||
        Math.abs(origin[1] - destination[1]) > 1e-5;
      if (hasDest) destPinRef.current.addTo(map);
      else destPinRef.current.remove();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    origin[0],
    origin[1],
    destination[0],
    destination[1],
    originLabel,
    originIsCurrent,
    destinationLabel,
    navigating,
  ]);

  // Cache the selected route's geometry + cumulative distances for on-line
  // truck animation. Reset the smoothed distance when the route changes.
  useEffect(() => {
    const sel = routes.find((r) => r.id === selectedRouteId) || routes[0];
    if (sel && sel.coordinates.length > 1) {
      const coords = sel.coordinates as LngLat[];
      routeGeomRef.current = { coords, cum: cumulativeMeters(coords) };
    } else {
      routeGeomRef.current = null;
    }
    animDistRef.current = null;
  }, [routes, selectedRouteId]);

  // ---- POI + hazard data / selection ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("pois") as maplibregl.GeoJSONSource)?.setData(poiData || EMPTY);
    map.setPaintProperty("pois", "circle-radius", [
      "case",
      ["==", ["get", "id"], selectedPoiId || "__none__"],
      11,
      ["interpolate", ["linear"], ["zoom"], 8, 5, 14, 8],
    ]);
    map.setPaintProperty("pois", "circle-stroke-width", [
      "case",
      ["==", ["get", "id"], selectedPoiId || "__none__"],
      3,
      2,
    ]);
  }, [poiData, selectedPoiId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("hazards") as maplibregl.GeoJSONSource)?.setData(hazardData || EMPTY);
  }, [hazardData]);

  // When NOT following (e.g. the user panned away), apply pitch/orientation
  // changes directly since the follow loop isn't driving the camera.
  useEffect(() => {
    const map = mapRef.current;
    if (map && readyRef.current && !follow) {
      map.easeTo({
        pitch,
        bearing: orientation === "north" ? 0 : map.getBearing(),
        duration: 500,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pitch, orientation]);

  return <div ref={containerRef} className="absolute inset-0" />;
}
