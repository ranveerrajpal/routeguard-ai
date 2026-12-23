import {
  Phone,
  Navigation,
  BookmarkPlus,
  BookmarkCheck,
  Clock,
  Truck,
  Droplet,
  ToggleRight,
  MapPin,
  Globe,
} from "lucide-react";
import type { Poi } from "../../lib/poiTypes";
import { POI_COLORS } from "../../lib/mapColors";

function miles(m: number) {
  return `${(m / 1609.344).toFixed(1)} mi`;
}

/** A field value or an explicit "Not available" so nothing is ever fabricated. */
function Val({ children }: { children: React.ReactNode }) {
  if (children === null || children === undefined || children === "")
    return <span className="text-slate-400">Not available</span>;
  return <span className="font-medium text-slate-700">{children}</span>;
}

export default function PoiCard({
  poi,
  selected,
  saved,
  onSelect,
  onNavigate,
  onToggleSave,
}: {
  poi: Poi;
  selected: boolean;
  saved: boolean;
  onSelect: () => void;
  onNavigate: () => void;
  onToggleSave: () => void;
}) {
  return (
    <div
      onClick={onSelect}
      className={`cursor-pointer rounded-xl border bg-white p-3 shadow-sm transition-all ${
        selected ? "border-navy ring-2 ring-navy/15" : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <span
            className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ background: POI_COLORS[poi.category] || "#64748b" }}
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-navy">{poi.name}</div>
            <div className="text-[11px] text-slate-500">{poi.subtype}</div>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xs font-bold text-slate-700">{miles(poi.distance_m)}</div>
          <div className="text-[10px] text-slate-400">from you</div>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        {poi.distanceFromRouteMi != null && (
          <Row icon={<Navigation className="h-3 w-3" />} label="Off route">
            <Val>{`${poi.distanceFromRouteMi.toFixed(1)} mi`}</Val>
          </Row>
        )}
        <Row icon={<Clock className="h-3 w-3" />} label="Hours">
          <Val>{poi.open_24_7 ? "24/7" : poi.opening_hours}</Val>
        </Row>
        {poi.category === "fuel" && (
          <Row icon={<Droplet className="h-3 w-3" />} label="Diesel">
            {poi.diesel ? (
              <span className="font-medium text-green-700">Available</span>
            ) : (
              <span className="text-slate-400">Unverified</span>
            )}
          </Row>
        )}
        <Row icon={<Truck className="h-3 w-3" />} label="Truck access">
          {poi.truck_accessible === true ? (
            <span className="font-medium text-green-700">Yes</span>
          ) : poi.truck_accessible === false ? (
            <span className="font-medium text-red-600">No</span>
          ) : (
            <span className="text-slate-400">Unverified</span>
          )}
        </Row>
        {poi.fee != null && (
          <Row icon={<ToggleRight className="h-3 w-3" />} label="Fee">
            <Val>{poi.fee}</Val>
          </Row>
        )}
        {poi.address && (
          <Row icon={<MapPin className="h-3 w-3" />} label="Address" full>
            <Val>{poi.address}</Val>
          </Row>
        )}
      </div>

      <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-100 pt-2">
        {poi.phone ? (
          <a
            href={`tel:${poi.phone}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 rounded-md bg-green-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-green-700"
          >
            <Phone className="h-3 w-3" /> Call
          </a>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1.5 text-[11px] font-medium text-slate-400">
            <Phone className="h-3 w-3" /> No number
          </span>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onNavigate();
          }}
          className="inline-flex items-center gap-1 rounded-md bg-navy px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-navy-700"
        >
          <Navigation className="h-3 w-3" /> Navigate
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave();
          }}
          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${
            saved
              ? "border-navy bg-navy/5 text-navy"
              : "border-slate-200 text-slate-500 hover:bg-slate-50"
          }`}
        >
          {saved ? <BookmarkCheck className="h-3 w-3" /> : <BookmarkPlus className="h-3 w-3" />}
          {saved ? "Saved" : "Add stop"}
        </button>
        {poi.website && (
          <a
            href={poi.website}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="ml-auto rounded-md p-1.5 text-slate-400 hover:bg-slate-100"
            title="Website"
          >
            <Globe className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </div>
  );
}

function Row({
  icon,
  label,
  children,
  full,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-1 ${full ? "col-span-2" : ""}`}>
      <span className="flex items-center gap-1 text-slate-400">
        {icon}
        {label}
      </span>
      {children}
    </div>
  );
}
