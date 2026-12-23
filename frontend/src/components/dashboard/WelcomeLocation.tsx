import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  MapPin,
  LocateFixed,
  Keyboard,
  Truck,
  ShieldAlert,
  Loader2,
} from "lucide-react";
import { Button, Input } from "../ui";
import { autocomplete } from "../../lib/api";
import type { GpsStatus } from "../../hooks/useGeolocation";

interface Props {
  gpsStatus: GpsStatus;
  gpsError: string | null;
  onEnableLive: () => void;
  onManual: (label: string, lng: number, lat: number) => void;
}

const STATUS_MESSAGE: Partial<Record<GpsStatus, string>> = {
  denied: "Location permission was denied. You can enter a starting point manually below.",
  unavailable: "GPS is currently unavailable. Try again or enter a location manually.",
  timeout: "GPS timed out. Make sure location is enabled, or enter a location manually.",
  unsupported: "This browser does not support geolocation. Please enter a location manually.",
};

export default function WelcomeLocation({
  gpsStatus,
  gpsError,
  onEnableLive,
  onManual,
}: Props) {
  const [manual, setManual] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (["denied", "unavailable", "timeout", "unsupported"].includes(gpsStatus)) {
      setManual(true);
    }
  }, [gpsStatus]);

  const submitManual = async () => {
    setErr(null);
    const t = text.trim();
    if (!t) return setErr("Enter a city, address, or lat,lon.");
    // Accept "lat,lon" directly; otherwise geocode via backend autocomplete.
    // onManual expects (label, lng, lat) — the typed order is lat,lon, so the
    // longitude (2nd number) must be passed first.
    const m = t.match(/^\s*(-?\d+(\.\d+)?)\s*,\s*(-?\d+(\.\d+)?)\s*$/);
    if (m) {
      onManual(t, parseFloat(m[3]), parseFloat(m[1]));
      return;
    }
    try {
      const res = await autocomplete(t);
      if (!res.length) return setErr("Could not find that location.");
      onManual(res[0].label, res[0].lon, res[0].lat);
    } catch {
      setErr("Location lookup failed. Try a lat,lon like 41.14,-104.82.");
    }
  };

  const prompting = gpsStatus === "prompting";

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-900 to-navy p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl"
      >
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy text-white">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-navy">Welcome to RouteGuard AI</h1>
            <p className="text-xs text-slate-500">Weather-aware truck navigation</p>
          </div>
        </div>

        <p className="mb-5 text-sm leading-relaxed text-slate-600">
          Enable your location to experience live truck navigation and
          weather-aware route monitoring. You can also plan a trip by entering a
          starting point manually.
        </p>

        {STATUS_MESSAGE[gpsStatus] && (
          <div className="mb-4 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{STATUS_MESSAGE[gpsStatus] || gpsError}</span>
          </div>
        )}

        <div className="space-y-3">
          <Button onClick={onEnableLive} disabled={prompting} className="w-full">
            {prompting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Requesting location…
              </>
            ) : (
              <>
                <LocateFixed className="h-4 w-4" /> Enable Live Location
              </>
            )}
          </Button>

          {!manual ? (
            <Button variant="outline" className="w-full" onClick={() => setManual(true)}>
              <Keyboard className="h-4 w-4" /> Enter Location Manually
            </Button>
          ) : (
            <div className="rounded-lg border border-slate-200 p-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-500">
                Starting point
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  placeholder="City, address, or 41.14,-104.82"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitManual()}
                />
              </div>
              {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
              <Button className="mt-3 w-full" onClick={submitManual}>
                Continue
              </Button>
            </div>
          )}
        </div>

        <p className="mt-5 text-[11px] leading-snug text-slate-400">
          Live GPS tracking uses your browser's location and works on HTTPS and
          localhost. Accuracy depends on your device and connectivity. Nothing is
          tracked until you grant permission.
        </p>
      </motion.div>
    </div>
  );
}
