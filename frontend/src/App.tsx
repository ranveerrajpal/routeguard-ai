import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as MLMap } from "maplibre-gl";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  FlaskConical,
  Satellite,
  BookOpen,
  Volume2,
  VolumeX,
  RefreshCw,
  WifiOff,
  Coffee,
  Navigation2,
} from "lucide-react";

import { analyzeRoutes } from "./lib/api";
import type { AnalysisResult } from "./lib/types";
import type { Poi } from "./lib/poiTypes";
import { accuracyTier } from "./utils/locationSmoothing";
import { mergeWeather } from "./utils/mergeWeather";
import { poisToGeoJSON, hazardsToGeoJSON } from "./utils/poiGeo";
import { RISK_ORDER } from "./lib/risk";
import type { Section } from "./lib/sections";
import { SECTION_CATEGORIES, POI_SECTIONS } from "./lib/sections";

import { useGeolocation } from "./hooks/useGeolocation";
import { useSimulatedDrive } from "./hooks/useSimulatedDrive";
import { useRouteProgress } from "./hooks/useRouteProgress";
import { useWeatherAlerts } from "./hooks/useWeatherAlerts";
import { useVoiceGuidance } from "./hooks/useVoiceGuidance";
import { usePoi } from "./hooks/usePoi";
import { useSavedStops, type SavedStop } from "./hooks/useSavedStops";
import { useDriverSession } from "./hooks/useDriverSession";
import { useHazards } from "./hooks/useHazards";
import { useTripHistory } from "./hooks/useTripHistory";
import { useOffline } from "./hooks/useOffline";
import { useIsDesktop } from "./hooks/useMediaQuery";

import SectionNav from "./components/shell/SectionNav";
import BottomSheet from "./components/shell/BottomSheet";
import SearchHome from "./components/shell/SearchHome";
import RestStopsPanel from "./components/sections/RestStopsPanel";
import FuelPanel from "./components/sections/FuelPanel";
import RoadsidePanel from "./components/sections/RoadsidePanel";
import SafetyPanel from "./components/sections/SafetyPanel";
import ReportsPanel from "./components/sections/ReportsPanel";
import TripsPanel from "./components/sections/TripsPanel";
import NavigationMap, { type TruckTarget } from "./components/navigation/NavigationMap";
import { fitToRoutes } from "./utils/fitBounds";
import NavigationHeader from "./components/dashboard/NavigationHeader";
import WelcomeLocation from "./components/dashboard/WelcomeLocation";
import TripPlanner, { type PlannerValues } from "./components/dashboard/TripPlanner";
import TripSummary, { type TripSummaryData } from "./components/dashboard/TripSummary";
import RouteSelector from "./components/routes/RouteSelector";
import NavInstructionBar from "./components/navigation/NavInstructionBar";
import TripProgress from "./components/navigation/TripProgress";
import NavigationControls, { type NavState } from "./components/navigation/NavigationControls";
import MapControls from "./components/navigation/MapControls";
import WeatherTimeline from "./components/weather/WeatherTimeline";
import WeatherAlert from "./components/weather/WeatherAlert";
import WeatherForecastSlider from "./components/weather/WeatherForecastSlider";
import DocsModal from "./components/DocsModal";
import { LoadingState, ErrorState } from "./components/StateViews";

type Mode = "welcome" | "planning" | "navigating" | "summary";
interface DriverOrigin {
  lng: number;
  lat: number;
  label: string;
  source: "gps" | "manual";
}

export default function App() {
  const [mode, setMode] = useState<Mode>("welcome");
  const [driver, setDriver] = useState<DriverOrigin | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState("");
  const [hourOffset, setHourOffset] = useState(0);
  const [navState, setNavState] = useState<NavState>("idle");
  const [positionSource, setPositionSource] = useState<"gps" | "simulated">("simulated");
  const [follow, setFollow] = useState(true);
  // Follow-camera zoom target. The map's follow loop lerps toward this, so the
  // zoom buttons adjust it (instead of being overridden) while following.
  const [navZoom, setNavZoom] = useState(16);
  const [orientation, setOrientation] = useState<"north" | "heading">("north");
  const [is3D, setIs3D] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showCheckpoints, setShowCheckpoints] = useState(true);
  const [docsOpen, setDocsOpen] = useState(false);
  const [summary, setSummary] = useState<TripSummaryData | null>(null);
  // Voice guidance on by default (incl. mobile). It only ever speaks during active
  // navigation, which the user starts with a tap, so autoplay rules are satisfied.
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [lastWxRefresh, setLastWxRefresh] = useState<number | null>(null);
  const [wxWarning, setWxWarning] = useState<string | null>(null);
  const wxBusy = useRef(false);

  // New Tier-1 feature state.
  const [activeSection, setActiveSection] = useState<Section>("navigation");
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [poiRadius, setPoiRadius] = useState(15000);

  // Detour: add a stop mid-trip without losing the main destination.
  const [detourCandidate, setDetourCandidate] = useState<{ name: string; destStr: string } | null>(null);
  const [detour, setDetour] = useState<{ label: string; lat: number; lon: number; stopName: string } | null>(null);
  const [detourArrived, setDetourArrived] = useState(false);
  const [autoStartPending, setAutoStartPending] = useState(false);
  const [rerouting, setRerouting] = useState(false);
  const offRouteSince = useRef<number | null>(null);
  const lastReroute = useRef(0);
  // Set when the user explicitly switches position source so the next off-route
  // check reroutes instantly, skipping the "confirm the deviation" wait.
  const forceReroute = useRef(false);

  const mapRef = useRef<MLMap | null>(null);
  const tripStart = useRef<number>(0);
  const awaitingGps = useRef(false);
  const lastPlanner = useRef<PlannerValues | null>(null);
  const resultRef = useRef<AnalysisResult | null>(null);
  resultRef.current = result;
  // Last known live position (GPS or simulated) — persists across trip
  // end/reset so "Use my location" always resolves to where you ACTUALLY are,
  // not the previous trip's origin.
  const lastPosRef = useRef<{ lat: number; lng: number } | null>(null);

  const gps = useGeolocation();
  const saved = useSavedStops();
  const session = useDriverSession();
  const hazardsStore = useHazards();
  const history = useTripHistory();
  const net = useOffline();
  const isDesktop = useIsDesktop();
  // On mobile, hide the map-control column while the search panel is open so its
  // suggestions aren't overlapped/cut off by the zoom/compass buttons.
  const [searchOpen, setSearchOpen] = useState(false);
  // Mobile bottom-sheet: whether it's expanded (vs the small peek), plus a signal
  // we bump to auto-expand it (e.g. when routes are found) so results are visible.
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [sheetExpandSignal, setSheetExpandSignal] = useState(0);
  const [sheetCollapseSignal, setSheetCollapseSignal] = useState(0);

  const selectedRoute = useMemo(
    () => result?.routes.find((r) => r.id === selectedRouteId) || result?.routes[0] || null,
    [result, selectedRouteId]
  );

  const sim = useSimulatedDrive(selectedRoute?.coordinates ?? null, 58);
  const navigating = mode === "navigating";
  const liveFix = positionSource === "simulated" ? sim.fix : gps.fix;
  if (liveFix) lastPosRef.current = { lat: liveFix.lat, lng: liveFix.lng };
  const progress = useRouteProgress(selectedRoute, navigating ? liveFix : null);

  // ---- POI discovery (only fetched when a service section is open) ----
  const poiCenter = useMemo(() => {
    const src =
      navigating && liveFix
        ? { lat: liveFix.lat, lon: liveFix.lng }
        : driver
        ? { lat: driver.lat, lon: driver.lng }
        : null;
    if (!src) return null;
    // Snap to a ~0.02° grid so small GPS movement doesn't refetch constantly.
    return { lat: Math.round(src.lat * 50) / 50, lon: Math.round(src.lon * 50) / 50 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigating, liveFix?.lat, liveFix?.lng, driver]);

  const poiEnabled = POI_SECTIONS.includes(activeSection) && !!poiCenter && net.online;
  const {
    data: pois,
    loading: poiLoading,
    error: poiError,
    disclaimer: poiDisclaimer,
    refetch: poiRefetch,
  } = usePoi(
    poiCenter,
    SECTION_CATEGORIES[activeSection],
    poiEnabled,
    selectedRoute?.coordinates ?? null,
    poiRadius
  );

  const poiGeo = useMemo(
    () => (POI_SECTIONS.includes(activeSection) ? poisToGeoJSON(pois) : null),
    [pois, activeSection]
  );
  const hazardGeo = useMemo(
    () => hazardsToGeoJSON(hazardsStore.active, hazardsStore.now),
    [hazardsStore.active, hazardsStore.now]
  );

  const { alert, dismiss } = useWeatherAlerts(
    progress.upcomingCheckpoints,
    progress.distanceAlongMi,
    progress.totalMi,
    selectedRoute?.total_duration_s ?? 0,
    navState === "active"
  );

  // ---- voice guidance (Web Speech API, off by default) ----
  const { speak } = useVoiceGuidance(voiceEnabled && navigating && navState === "active");

  useEffect(() => {
    const nm = progress.nextManeuver;
    if (!nm) return;
    const miles = nm.distanceM / 1609.344;
    let phrase = "";
    let bucket = "";
    if (miles <= 0.08) {
      phrase = `${nm.label} now.`;
      bucket = "now";
    } else if (miles <= 0.3) {
      phrase = `In 500 feet, ${nm.label.toLowerCase()}.`;
      bucket = "near";
    } else if (miles <= 1.1) {
      phrase = `In one mile, ${nm.label.toLowerCase()}.`;
      bucket = "1mi";
    } else return;
    speak(phrase, `turn-${Math.round(nm.atM)}-${bucket}`);
  }, [progress.nextManeuver, speak]);

  useEffect(() => {
    if (navigating && progress.distanceRemainingMi < 0.3)
      speak("You have arrived at your destination.", "arrived");
  }, [navigating, progress.distanceRemainingMi, speak]);

  useEffect(() => {
    if (!alert) return;
    const label = alert.risk.replace("_", " ").toLowerCase();
    speak(
      `Caution. ${label} weather conditions in ${Math.round(alert.distanceMi)} miles.`,
      `wx-${alert.checkpointIndex}-${alert.risk}`
    );
  }, [alert, speak]);

  // ---- live weather re-polling while navigating (polled, not per GPS update) ----
  const refreshWeather = useCallback(async () => {
    if (!driver || !lastPlanner.current || wxBusy.current) return;
    wxBusy.current = true;
    try {
      const v = lastPlanner.current;
      const fresh = await analyzeRoutes({
        origin: `${driver.lat},${driver.lng}`,
        destination: v.destination,
        departure_datetime: new Date().toISOString(), // evaluate weather at "now"
        load_weight: v.weight,
        load_unit: v.unit,
        sampling_interval_miles: v.interval,
      });
      const prev = resultRef.current;
      if (!prev) {
        setResult(fresh);
      } else {
        const before = prev.routes.find((r) => r.id === selectedRouteId);
        const after = fresh.routes.find((r) => r.id === selectedRouteId);
        if (
          before &&
          after &&
          RISK_ORDER.indexOf(after.statistics.max_risk) >
            RISK_ORDER.indexOf(before.statistics.max_risk)
        ) {
          setWxWarning(
            `Weather on ${after.name} has worsened to ${after.statistics.max_risk.replace(
              "_",
              " "
            )}. Review alternatives when safely stopped.`
          );
        }
        setResult(mergeWeather(prev, fresh));
      }
      setLastWxRefresh(Date.now());
    } catch {
      /* keep last good weather on failure */
    } finally {
      wxBusy.current = false;
    }
  }, [driver, selectedRouteId]);

  useEffect(() => {
    if (navState !== "active" || net.offline) return;
    const t = setInterval(refreshWeather, 4 * 60 * 1000);
    return () => clearInterval(t);
  }, [navState, refreshWeather, net.offline]);

  // ---- GPS granted during welcome -> become the driver origin ----
  useEffect(() => {
    if (awaitingGps.current && gps.fix) {
      awaitingGps.current = false;
      setDriver({
        lng: gps.fix.lng,
        lat: gps.fix.lat,
        label: `Current location (${gps.fix.lat.toFixed(3)}, ${gps.fix.lng.toFixed(3)})`,
        source: "gps",
      });
      setPositionSource("gps");
      setMode("planning");
    }
  }, [gps.fix]);

  const enableLive = useCallback(() => {
    awaitingGps.current = true;
    gps.request();
  }, [gps]);

  const setManual = useCallback((label: string, lng: number, lat: number) => {
    setDriver({ lng, lat, label, source: "manual" });
    setPositionSource("simulated");
    setMode("planning");
  }, []);

  // ---- analyze ----
  const runAnalysis = useCallback(
    async (v: PlannerValues) => {
      lastPlanner.current = v;
      // Resolve the start: "Use my location" means your ACTUAL current position
      // (live GPS or the last known position along a trip) — not the previous
      // trip's origin. Fall back to the driver origin only if nothing else.
      let originStr: string;
      if (v.originMode === "gps") {
        const src = liveFix ?? lastPosRef.current ?? gps.fix ?? driver;
        if (!src) return;
        originStr = `${src.lat},${src.lng}`;
      } else {
        originStr = v.origin;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await analyzeRoutes({
          origin: originStr,
          destination: v.destination,
          departure_datetime: v.departureIso,
          load_weight: v.weight,
          load_unit: v.unit,
          sampling_interval_miles: v.interval,
        });
        setResult(res);
        setSelectedRouteId(res.recommendation.recommended_route_id || res.routes[0]?.id || "");
        setHourOffset(0);
        // The chosen start becomes the current-location / origin.
        setDriver({
          lng: res.origin.lon,
          lat: res.origin.lat,
          label: v.originMode === "gps" ? "Your location" : res.origin.label,
          source: v.originMode === "gps" ? "gps" : "manual",
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Analysis failed.");
      } finally {
        setLoading(false);
      }
    },
    [driver, positionSource, gps.fix, liveFix]
  );

  // Re-route to a chosen place. ``autoStart`` continues navigation immediately
  // (used for detours); otherwise we land on the route picker. ``label`` keeps a
  // friendly destination name even when routing by raw coordinates.
  const analyzeTo = useCallback(
    async (destStr: string, label?: string, autoStart = false) => {
      if (!driver) return;
      const origin =
        mode === "navigating" && liveFix
          ? `${liveFix.lat},${liveFix.lng}` // detour starts from current position
          : `${driver.lat},${driver.lng}`;
      const v = lastPlanner.current;
      setActiveSection("navigation");
      setLoading(true);
      setError(null);
      try {
        const res = await analyzeRoutes({
          origin,
          destination: destStr,
          departure_datetime: new Date().toISOString(),
          load_weight: v?.weight ?? 35000,
          load_unit: v?.unit ?? "lb",
          sampling_interval_miles: v?.interval ?? 25,
          // Mid-trip reroutes/detours auto-start and only need one best route;
          // planning views (autoStart=false) still get the 3 alternatives.
          fast: autoStart,
        });
        if (label) res.destination.label = label;
        setResult(res);
        setSelectedRouteId(res.recommendation.recommended_route_id || res.routes[0]?.id || "");
        setHourOffset(0);
        if (autoStart) setAutoStartPending(true);
        else setMode("planning");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not route to that place.");
      } finally {
        setLoading(false);
      }
    },
    [driver, mode, liveFix]
  );

  // Tapping "Navigate" on a POI/stop: if already driving, offer a detour
  // (keeps the main destination); otherwise route there normally.
  const requestNavigate = useCallback(
    (destStr: string, name: string) => {
      if (mode === "navigating" && result) setDetourCandidate({ name, destStr });
      else analyzeTo(destStr, name, false);
    },
    [mode, result, analyzeTo]
  );
  const navigateToPoi = useCallback((poi: Poi) => requestNavigate(`${poi.lat},${poi.lon}`, poi.name), [requestNavigate]);
  const navigateToStop = useCallback((s: SavedStop) => requestNavigate(`${s.lat},${s.lon}`, s.name), [requestNavigate]);

  const confirmDetour = useCallback(() => {
    if (!detourCandidate || !result) return;
    const orig = result.destination;
    setDetour({ label: orig.label, lat: orig.lat, lon: orig.lon, stopName: detourCandidate.name });
    setDetourArrived(false);
    const dc = detourCandidate;
    setDetourCandidate(null);
    analyzeTo(dc.destStr, dc.name, true);
  }, [detourCandidate, result, analyzeTo]);

  const resumeOriginal = useCallback(() => {
    if (!detour) return;
    const d = detour;
    setDetour(null);
    setDetourArrived(false);
    analyzeTo(`${d.lat},${d.lon}`, d.label, true);
  }, [detour, analyzeTo]);

  // ---- off-route auto-reroute (Google-Maps style) ----
  const reroute = useCallback(async () => {
    const r = resultRef.current;
    if (!r) return;
    setRerouting(true);
    const d = r.destination; // keep heading to the same place, from here
    await analyzeTo(`${d.lat},${d.lon}`, d.label, true);
    setRerouting(false);
  }, [analyzeTo]);

  useEffect(() => {
    // Only while actively driving a route and not already re-planning.
    if (navState !== "active" || mode !== "navigating" || rerouting) {
      offRouteSince.current = null;
      return;
    }
    const OFFROUTE_M = 70; // beyond GPS noise = genuinely off the road
    if (progress.offsetM <= OFFROUTE_M) {
      offRouteSince.current = null;
      return;
    }
    // Explicit source switch (e.g. Simulate → Live GPS): reroute instantly,
    // bypassing the deviation-confirmation wait and the cooldown.
    if (forceReroute.current) {
      forceReroute.current = false;
      lastReroute.current = Date.now();
      offRouteSince.current = null;
      reroute();
      return;
    }
    if (offRouteSince.current == null) offRouteSince.current = Date.now();
    const offFor = Date.now() - offRouteSince.current;
    // Confirm the deviation for a few seconds, and cool down between reroutes.
    if (offFor > 4000 && Date.now() - lastReroute.current > 15000) {
      lastReroute.current = Date.now();
      offRouteSince.current = null;
      reroute();
    }
  }, [progress.offsetM, navState, mode, rerouting, reroute]);

  // While planning, pop the sheet open when routes are found so results show.
  useEffect(() => {
    if (result && !navigating) setSheetExpandSignal((n) => n + 1);
  }, [result, navigating]);

  // When navigation starts, collapse the sheet so the map + turn-by-turn take
  // over the screen (the instruction bar is overlaid on the map).
  useEffect(() => {
    if (navigating) setSheetCollapseSignal((n) => n + 1);
  }, [navigating]);
  const toggleSave = useCallback(
    (poi: Poi) => (saved.has(poi.id) ? saved.remove(poi.id) : saved.add(poi)),
    [saved]
  );
  const selectPoi = useCallback(
    (id: string) => {
      setSelectedPoiId(id);
      const p = pois.find((x) => x.id === id);
      if (p && mapRef.current) {
        setFollow(false);
        mapRef.current.easeTo({
          center: [p.lon, p.lat],
          zoom: Math.max(mapRef.current.getZoom(), 13),
          duration: 600,
        });
      }
    },
    [pois]
  );

  // Fit map to routes after analysis (planning view).
  useEffect(() => {
    if (result && mapRef.current && mode === "planning") {
      fitToRoutes(mapRef.current, result.routes);
    }
  }, [result, mode]);

  // ---- truck target ----
  const target: TruckTarget | null = useMemo(() => {
    // The truck only exists once the trip has started. While planning, the
    // blue current-location dot marks your position instead.
    if (!navigating) return null;
    if (progress.snapped) {
      // Off the planned route (a wrong turn, or just switched to live GPS):
      // show the ACTUAL position so the truck visibly leaves the line; the
      // auto-reroute will then re-plan from here.
      if (liveFix && progress.offsetM > 45) {
        return {
          lng: liveFix.lng,
          lat: liveFix.lat,
          heading: liveFix.heading ?? progress.routeHeading ?? 0,
        };
      }
      // Otherwise animate the truck ALONG the route by distance travelled so it
      // stays exactly on the line (never beside it).
      const heading = progress.routeHeading ?? liveFix?.heading ?? 0;
      return {
        lng: progress.snapped[0],
        lat: progress.snapped[1],
        heading,
        distanceAlongM: progress.distanceAlongMi * 1609.344,
      };
    }
    // Navigating but no route match yet — show the live position.
    if (liveFix) return { lng: liveFix.lng, lat: liveFix.lat, heading: liveFix.heading ?? 0 };
    return null;
  }, [
    navigating,
    progress.snapped,
    progress.routeHeading,
    progress.offsetM,
    progress.distanceAlongMi,
    liveFix,
  ]);

  // ---- nav controls ----
  const startNav = () => {
    setMode("navigating");
    setNavState("active");
    setFollow(true);
    setOrientation("heading");
    setIs3D(true);
    tripStart.current = Date.now();
    session.startSession();
    setActiveSection("navigation");
    if (positionSource === "simulated") sim.start();
    // The map's follow loop smoothly zooms/tilts into the close-up nav camera.
  };
  const pauseNav = () => {
    setNavState("paused");
    if (positionSource === "simulated") sim.pause();
  };
  const resumeNav = () => {
    setNavState("active");
    if (positionSource === "simulated") sim.start();
  };
  const endNav = useCallback(
    (completed: boolean) => {
      if (positionSource === "simulated") sim.pause();
      const route = selectedRoute;
      const data = {
        distanceMi: completed
          ? route?.total_distance_mi ?? 0
          : progress.distanceAlongMi,
        durationS: route?.total_duration_s ?? 0,
        startedAt: tripStart.current || Date.now(),
        endedAt: Date.now(),
        routeName: route?.name ?? "Route",
        maxRisk: route?.statistics.max_risk ?? ("LOW" as const),
        hazardCheckpoints:
          route?.checkpoints.filter((c) =>
            ["HIGH", "SEVERE", "NO_TRAVEL"].includes(c.final_risk)
          ).length ?? 0,
        completed,
      };
      setSummary(data);
      history.add(data);
      session.endSession();
      setDetour(null);
      setDetourArrived(false);
      setNavState("idle");
      setMode("summary");
    },
    [positionSource, sim, selectedRoute, progress.distanceAlongMi, history, session]
  );

  // After a detour/resume re-route lands, continue navigating automatically.
  useEffect(() => {
    if (autoStartPending && result) {
      setAutoStartPending(false);
      startNav();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartPending, result]);

  // Route essentially finished: on a detour, stop and offer to resume the main
  // destination; otherwise complete the trip.
  useEffect(() => {
    if (navState === "active" && progress.percent >= 99.7) {
      if (detour && !detourArrived) {
        pauseNav();
        setDetourArrived(true);
      } else if (!detour) {
        endNav(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navState, progress.percent, detour, detourArrived]);

  // ---- map controls ----
  const recenter = () => {
    if (navigating) {
      setFollow(true); // the follow loop smoothly returns to the truck
    } else if (mapRef.current && result) {
      fitToRoutes(mapRef.current, result.routes);
    }
  };
  const togglePitch = () => setIs3D((v) => !v);

  // Switch position source. Live GPS must actually start the watch (a manual
  // user never requested it) and stop the simulator; Simulate resumes the sim.
  const selectGps = useCallback(() => {
    setPositionSource("gps");
    gps.request();
    sim.pause();
    // If we're mid-trip, reroute from the real GPS fix immediately (no 4s wait).
    if (navState === "active") forceReroute.current = true;
  }, [gps, sim, navState]);
  const selectSim = useCallback(() => {
    setPositionSource("simulated");
    if (navState === "active") sim.start();
  }, [sim, navState]);

  const resetAll = () => {
    setResult(null);
    setSummary(null);
    setNavState("idle");
    setSelectedRouteId("");
    setDetour(null);
    setDetourArrived(false);
    sim.reset();
    setMode("planning");
  };

  // Reopen the planner to change start/destination (keeps current location).
  const newTrip = () => {
    setResult(null);
    setSelectedRouteId("");
    setMode("planning");
  };

  // ---------------- render ----------------
  if (mode === "welcome") {
    return (
      <WelcomeLocation
        gpsStatus={gps.status}
        gpsError={gps.error}
        onEnableLive={enableLive}
        onManual={setManual}
      />
    );
  }

  if (mode === "summary" && summary) {
    return <TripSummary data={summary} onDone={resetAll} />;
  }

  const originLngLat: [number, number] = driver ? [driver.lng, driver.lat] : [0, 0];
  const destLngLat: [number, number] = result
    ? [result.destination.lon, result.destination.lat]
    : originLngLat;
  const speedMph = liveFix?.speed != null ? Math.round(liveFix.speed * 2.2369362921) : 0;
  const arrived = navigating && progress.distanceRemainingMi < 0.3;

  const remainingMi = navigating
    ? progress.distanceRemainingMi
    : selectedRoute?.total_distance_mi ?? 0;
  const adverseAhead =
    navigating &&
    progress.upcomingCheckpoints.some((c) =>
      ["HIGH", "SEVERE", "NO_TRAVEL"].includes(c.final_risk)
    );
  const poiCommon = {
    pois,
    loading: poiLoading,
    error: poiError,
    disclaimer: poiDisclaimer,
    radiusM: poiRadius,
    selectedPoiId,
    onSelect: selectPoi,
    onNavigate: navigateToPoi,
    onToggleSave: toggleSave,
    isSaved: saved.has,
    onExpandRadius: () => setPoiRadius((r) => Math.min(40000, r + 15000)),
    onRetry: poiRefetch,
  };

  // Section tabs are pinned (mobile: a fixed header in the bottom sheet that
  // scrolls horizontally); the body scrolls under them.
  const sectionNav = (
    <SectionNav
      active={activeSection}
      onChange={setActiveSection}
      safetyAlert={session.reminderDue}
    />
  );
  const panelBody = (
    <>

      {activeSection === "stops" && (
        <RestStopsPanel {...poiCommon} remainingMi={remainingMi} adverseAhead={adverseAhead} />
      )}
      {activeSection === "fuel" && <FuelPanel {...poiCommon} remainingMi={remainingMi} />}
      {activeSection === "roadside" && <RoadsidePanel {...poiCommon} />}
      {activeSection === "safety" && <SafetyPanel session={session} />}
      {activeSection === "reports" && <ReportsPanel store={hazardsStore} location={poiCenter} />}
      {activeSection === "trips" && (
        <TripsPanel
          stops={saved.stops}
          trips={history.trips}
          onNavigateStop={navigateToStop}
          onRemoveStop={saved.remove}
        />
      )}

      {activeSection === "navigation" && (
        <>
          <div className="mb-3 flex items-center gap-1 rounded-lg bg-white p-1 shadow-sm">
            <SourceBtn
              active={positionSource === "gps"}
              onClick={selectGps}
              icon={<Satellite className="h-3.5 w-3.5" />}
              label="Live GPS"
            />
            <SourceBtn
              active={positionSource === "simulated"}
              onClick={selectSim}
              icon={<FlaskConical className="h-3.5 w-3.5" />}
              label="Simulate drive"
            />
            <button
              onClick={() => setVoiceEnabled((v) => !v)}
              className={`ml-auto rounded-md p-1.5 transition-colors ${
                voiceEnabled ? "bg-navy text-white" : "text-slate-400 hover:bg-slate-100"
              }`}
              title={voiceEnabled ? "Voice guidance on" : "Voice guidance off"}
            >
              {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              onClick={() => setDocsOpen(true)}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"
              title="How it works"
            >
              <BookOpen className="h-4 w-4" />
            </button>
          </div>

          {loading && (
            <div className="h-48">
              <LoadingState message="Finding routes & sampling weather…" />
            </div>
          )}
          {error && !loading && (
            <div className="h-48">
              <ErrorState
                message={error}
                onRetry={lastPlanner.current ? () => runAnalysis(lastPlanner.current!) : undefined}
              />
            </div>
          )}

          {!loading && !error && !result && driver && (
            <TripPlanner
              originLabel={driver.label}
              originIsCurrent={driver.source === "gps"}
              loading={loading}
              onSubmit={runAnalysis}
            />
          )}

          {!loading && result && selectedRoute && (
            <div className="space-y-3">
              <WeatherForecastSlider
                route={selectedRoute}
                departureIso={result.departure_datetime}
                horizon={result.forecast_horizon_hours}
                hourOffset={hourOffset}
                onChange={setHourOffset}
              />

              {navigating ? (
                <>
                  {lastWxRefresh && (
                    <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                      <RefreshCw className="h-3 w-3" /> Weather updated{" "}
                      {new Date(lastWxRefresh).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  )}
                  <TripProgress
                    progress={progress}
                    routeRisk={selectedRoute.statistics.max_risk}
                    speedMph={positionSource === "simulated" ? 58 : speedMph}
                  />
                  <div className="rounded-2xl bg-white/95 p-3 shadow-card">
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                      Your journey ahead
                    </h3>
                    <WeatherTimeline
                      checkpoints={progress.upcomingCheckpoints}
                      alongMi={progress.distanceAlongMi}
                      totalMi={progress.totalMi}
                      totalDurationS={selectedRoute.total_duration_s}
                    />
                  </div>
                  <NavigationControls
                    state={navState}
                    source={positionSource}
                    onStart={startNav}
                    onPause={pauseNav}
                    onResume={resumeNav}
                    onEnd={() => endNav(false)}
                    onWrongTurn={() => {
                      // Collapse the sheet so the map pops up and the wrong turn
                      // + reroute are clearly visible.
                      setSheetCollapseSignal((n) => n + 1);
                      sim.wrongTurn();
                    }}
                  />
                </>
              ) : (
                <RouteSelector
                  result={result}
                  selectedRouteId={selectedRoute.id}
                  onSelect={setSelectedRouteId}
                  onStart={startNav}
                  onNewTrip={newTrip}
                />
              )}
            </div>
          )}
        </>
      )}
    </>
  );
  // Desktop side panel keeps tabs + body together in one scroll area.
  const panelContent = (
    <>
      {sectionNav}
      {panelBody}
    </>
  );

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-slate-950">
      {driver && (
        <NavigationMap
          routes={result?.routes ?? []}
          selectedRouteId={selectedRoute?.id ?? ""}
          hourOffset={hourOffset}
          target={target}
          follow={follow && navigating}
          navZoom={navZoom}
          orientation={orientation}
          pitch={is3D ? 58 : 0}
          showHeatmap={showHeatmap}
          showCheckpoints={showCheckpoints}
          origin={originLngLat}
          destination={destLngLat}
          originLabel={result ? result.origin.label.split(",")[0] : driver?.label ?? ""}
          originIsCurrent={driver?.source === "gps"}
          destinationLabel={result ? result.destination.label.split(",")[0] : ""}
          navigating={navigating}
          poiData={poiGeo}
          hazardData={activeSection === "reports" || navigating ? hazardGeo : null}
          selectedPoiId={selectedPoiId}
          onSelectRoute={setSelectedRouteId}
          onUserInteract={() => setFollow(false)}
          onPoiSelect={selectPoi}
          onMapReady={(m) => (mapRef.current = m)}
        />
      )}

      {/* Hide the header on mobile while navigating so only the turn-by-turn
          banner shows at the top (desktop keeps it; planning keeps it). */}
      {!(navigating && !isDesktop) && (
        <NavigationHeader
          tripStatus={
            navigating
              ? navState === "paused"
                ? "Navigation paused"
                : "Navigation in progress"
              : result
              ? "Route planning"
              : "Plan your trip"
          }
          source={navigating ? positionSource : driver?.source ?? "manual"}
          accuracyM={gps.fix?.accuracy}
          tier={gps.fix ? accuracyTier(gps.fix.accuracy) : undefined}
          stale={positionSource === "gps" && gps.stale}
          speedEstimated={gps.speed?.estimated}
          corridorRisk={selectedRoute?.statistics.max_risk ?? null}
        />
      )}

      {/* GPS-lost banner */}
      <AnimatePresence>
        {navigating && positionSource === "gps" && gps.stale && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="absolute left-1/2 top-[calc(5rem_+_env(safe-area-inset-top))] z-[600] flex -translate-x-1/2 items-center gap-2 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-lg lg:top-16"
          >
            <AlertTriangle className="h-4 w-4" /> GPS signal lost — showing last known position
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rerouting banner */}
      <AnimatePresence>
        {rerouting && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="absolute left-1/2 top-[calc(5rem_+_env(safe-area-inset-top))] z-[660] flex -translate-x-1/2 items-center gap-2 rounded-full bg-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-lg lg:top-16"
          >
            <RefreshCw className="h-4 w-4 animate-spin" /> Rerouting…
          </motion.div>
        )}
      </AnimatePresence>

      {/* Offline banner */}
      {net.offline && (
        <div className="absolute left-1/2 top-16 z-[650] flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-800 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="h-4 w-4" /> Offline — cached route &amp; saved info available. Live weather paused.
        </div>
      )}

      {/* Rest reminder toast */}
      <AnimatePresence>
        {session.reminderDue && navigating && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="absolute left-1/2 top-28 z-[640] flex -translate-x-1/2 items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-lg"
          >
            <Coffee className="h-4 w-4" /> Consider a rest break
            <button onClick={session.takeBreak} className="rounded bg-white/25 px-2 py-0.5 hover:bg-white/35">
              I stopped
            </button>
            <button onClick={() => session.snooze(15)} className="rounded bg-white/10 px-2 py-0.5 hover:bg-white/20">
              Snooze
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Instruction bar (navigating) */}
      {navigating && (
        <div className="absolute left-0 right-0 top-[calc(0.75rem_+_env(safe-area-inset-top))] z-[550] mx-auto w-[min(92%,440px)] lg:left-[400px] lg:right-auto lg:top-16 lg:mx-0">
          <NavInstructionBar
            maneuver={progress.nextManeuver}
            destinationLabel={result?.destination.label.split(",")[0] ?? "destination"}
            arrived={arrived}
            distanceRemainingMi={progress.distanceRemainingMi}
            etaMs={progress.etaMs}
          />
          <div className="mt-2">
            <WeatherAlert alert={alert} onDismiss={dismiss} />
          </div>
          <AnimatePresence>
            {wxWarning && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-2 flex items-start justify-between gap-2 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-lg"
              >
                <span className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {wxWarning}
                </span>
                <button
                  onClick={() => setWxWarning(null)}
                  className="shrink-0 text-base leading-none"
                >
                  ×
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {detour && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-sky-500/90 px-3 py-2 text-xs font-semibold text-white shadow-lg">
              <span className="flex min-w-0 items-center gap-1.5">
                <Navigation2 className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {detourArrived ? `Arrived at ${detour.stopName}` : `Detour → ${detour.stopName}`}
                  <span className="opacity-80"> · then {detour.label.split(",")[0]}</span>
                </span>
              </span>
              <button
                onClick={resumeOriginal}
                className="shrink-0 rounded bg-white/25 px-2 py-0.5 hover:bg-white/35"
              >
                Resume
              </button>
            </div>
          )}
        </div>
      )}

      {/* Search-first entry (planning) */}
      {driver && !navigating && (
        <div
          className={`absolute left-1/2 top-[calc(5rem_+_env(safe-area-inset-top))] z-[560] w-[min(92%,460px)] -translate-x-1/2 lg:left-[404px] lg:right-auto lg:top-16 lg:translate-x-0 ${
            sheetExpanded && !isDesktop ? "hidden" : ""
          }`}
        >
          <SearchHome
            onPickDestination={(label, lon, lat) => analyzeTo(`${lat},${lon}`, label, false)}
            onPickService={(section) => setActiveSection(section)}
            onOpenChange={setSearchOpen}
          />
        </div>
      )}

      {/* Map controls. On mobile they sit lower (clear of the search bar) and hide
          while searching or when the bottom sheet is expanded, so nothing overlaps. */}
      <div
        className={`absolute right-3 top-[calc(9rem_+_env(safe-area-inset-top))] z-[550] lg:top-20 ${
          (searchOpen || sheetExpanded) && !isDesktop ? "hidden" : ""
        }`}
      >
        <MapControls
          following={follow || !navigating}
          orientation={orientation}
          is3D={is3D}
          showHeatmap={showHeatmap}
          showCheckpoints={showCheckpoints}
          onRecenter={recenter}
          onZoomIn={() =>
            follow && navigating
              ? setNavZoom((z) => Math.min(18, z + 1))
              : mapRef.current?.zoomIn()
          }
          onZoomOut={() =>
            follow && navigating
              ? setNavZoom((z) => Math.max(10, z - 1))
              : mapRef.current?.zoomOut()
          }
          onToggleOrientation={() => setOrientation((o) => (o === "heading" ? "north" : "heading"))}
          onTogglePitch={togglePitch}
          onToggleHeatmap={() => setShowHeatmap((v) => !v)}
          onToggleCheckpoints={() => setShowCheckpoints((v) => !v)}
        />
      </div>

      {/* Side panel (desktop) / draggable bottom sheet (mobile) */}
      {driver &&
        (isDesktop ? (
          <div className="scroll-thin pointer-events-auto absolute bottom-3 left-3 top-16 z-[500] w-[380px] overflow-y-auto rounded-2xl border border-slate-700/60 bg-slate-900/85 p-3 shadow-2xl backdrop-blur">
            {panelContent}
          </div>
        ) : (
          <BottomSheet
            header={sectionNav}
            onSnapChange={setSheetExpanded}
            expandSignal={sheetExpandSignal}
            collapseSignal={sheetCollapseSignal}
          >
            {panelBody}
          </BottomSheet>
        ))}

      {docsOpen && <DocsModal onClose={() => setDocsOpen(false)} />}

      {/* Detour consent */}
      {detourCandidate && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setDetourCandidate(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="flex items-center gap-2 text-base font-bold text-sky-300">
              <Navigation2 className="h-4 w-4" /> Add a stop?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Add <b className="text-white">{detourCandidate.name}</b> as a stop along your
              trip. You'll navigate there now and automatically continue to{" "}
              <b className="text-white">{result?.destination.label.split(",")[0]}</b>{" "}
              afterward — no need to re-enter your destination.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setDetourCandidate(null)}
                className="flex-1 rounded-lg border border-slate-600 px-3 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={confirmDetour}
                className="flex-1 rounded-lg bg-sky-500 px-3 py-2.5 text-sm font-semibold text-white hover:bg-sky-400"
              >
                Add stop
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SourceBtn({
  active,
  disabled,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? "bg-navy text-white" : "text-slate-500 hover:bg-slate-100"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
