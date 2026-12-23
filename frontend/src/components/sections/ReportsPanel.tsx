import { useMemo, useState } from "react";
import { TriangleAlert, Send, Camera, Check, MapPin, X } from "lucide-react";
import type { HazardsStore } from "../../hooks/useHazards";
import { HAZARD_META, STATUS_LABEL, hazardStatus, ageLabel, type HazardType } from "../../lib/hazards";
import { Button } from "../ui";

const TYPES = Object.keys(HAZARD_META) as HazardType[];

function haversineMi(aLat: number, aLon: number, bLat: number, bLon: number) {
  const R = 3958.8;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const la1 = (aLat * Math.PI) / 180;
  const la2 = (bLat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function downscalePhoto(file: File): Promise<string | null> {
  try {
    const img = await createImageBitmap(file);
    const max = 480;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.6);
  } catch {
    return null;
  }
}

export default function ReportsPanel({
  store,
  location,
}: {
  store: HazardsStore;
  location: { lat: number; lon: number } | null;
}) {
  const [type, setType] = useState<HazardType>("pothole");
  const [desc, setDesc] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const submit = () => {
    if (!location) {
      setToast("Your location is needed to place a report.");
      return;
    }
    store.report(type, desc.trim(), location.lat, location.lon, photo);
    setDesc("");
    setPhoto(null);
    setOpen(false);
    setToast("Report submitted. Thank you for keeping drivers informed.");
    setTimeout(() => setToast(null), 3000);
  };

  const nearby = useMemo(() => {
    const list = store.active.map((h) => ({
      h,
      dist: location ? haversineMi(location.lat, location.lon, h.lat, h.lon) : null,
    }));
    list.sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9));
    return list;
  }, [store.active, location]);

  return (
    <div className="space-y-3">
      {toast && (
        <div className="rounded-lg bg-navy px-3 py-2 text-xs font-medium text-white">{toast}</div>
      )}

      {!open ? (
        <Button className="w-full" onClick={() => setOpen(true)}>
          <TriangleAlert className="h-4 w-4" /> Report a road hazard
        </Button>
      ) : (
        <div className="rounded-2xl bg-white p-3 shadow-card">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">New report</h3>
            <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {TYPES.map((t) => (
              <button
                key={t}
                onClick={() => setType(t)}
                className={`rounded-lg border p-1.5 text-[10px] font-semibold leading-tight transition-colors ${
                  type === t ? "border-navy bg-navy text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span
                  className="mx-auto mb-1 block h-2 w-2 rounded-full"
                  style={{ background: HAZARD_META[t].color }}
                />
                {HAZARD_META[t].label}
              </button>
            ))}
          </div>
          <textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Optional description (e.g. right lane blocked)…"
            rows={2}
            className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
          />
          <div className="mt-2 flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
              <Camera className="h-3.5 w-3.5" /> {photo ? "Photo added" : "Add photo"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setPhoto(await downscalePhoto(f));
                }}
              />
            </label>
            <span className="flex items-center gap-1 text-[11px] text-slate-400">
              <MapPin className="h-3 w-3" />
              {location ? `${location.lat.toFixed(3)}, ${location.lon.toFixed(3)}` : "No location"}
            </span>
          </div>
          {photo && (
            <img src={photo} alt="hazard" className="mt-2 h-24 w-full rounded-lg object-cover" />
          )}
          <Button className="mt-2 w-full" onClick={submit} disabled={!location}>
            <Send className="h-4 w-4" /> Submit report
          </Button>
        </div>
      )}

      <h3 className="px-0.5 text-xs font-bold uppercase tracking-wide text-slate-500">
        Nearby reports ({nearby.length})
      </h3>
      {nearby.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          No active community reports in your area. Reports you submit are stored on this device.
        </p>
      ) : (
        <div className="space-y-2">
          {nearby.map(({ h, dist }) => {
            const status = hazardStatus(h, store.now);
            return (
              <div key={h.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-navy">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: HAZARD_META[h.type].color }} />
                    {HAZARD_META[h.type].label}
                  </span>
                  {dist != null && <span className="text-xs font-semibold text-slate-500">{dist.toFixed(1)} mi</span>}
                </div>
                {h.description && <p className="mt-1 text-xs text-slate-600">{h.description}</p>}
                {h.photo && <img src={h.photo} alt="" className="mt-2 h-20 w-full rounded-lg object-cover" />}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    {STATUS_LABEL[status]} · {ageLabel(h.createdAt, store.now)}
                    {h.confirms > 0 ? ` · ${h.confirms} confirms` : ""}
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => store.confirm(h.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-green-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-green-700"
                    >
                      <Check className="h-3 w-3" /> Still there
                    </button>
                    <button
                      onClick={() => store.resolve(h.id)}
                      className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-50"
                    >
                      Cleared
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="px-0.5 text-[10px] leading-snug text-slate-400">
        Community reports are unverified and may be outdated. They are not official road
        closures or confirmed incidents. Stored locally on this device.
      </p>
    </div>
  );
}
