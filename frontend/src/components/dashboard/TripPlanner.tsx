import { useEffect, useRef, useState } from "react";
import {
  MapPin,
  CalendarClock,
  Weight,
  Ruler,
  Search,
  Loader2,
  LocateFixed,
  Pencil,
} from "lucide-react";
import { Button, Input, Label, Select } from "../ui";
import { autocomplete } from "../../lib/api";
import type { AutocompleteResult } from "../../lib/types";

export interface PlannerValues {
  originMode: "gps" | "manual";
  origin: string; // place text when manual (ignored for gps)
  destination: string;
  departureIso: string;
  weight: number;
  unit: "lb" | "kg";
  interval: 10 | 25 | 50;
}

function defaultDateTime(): string {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  const p = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** An autocomplete location input. */
function LocationField({
  value,
  onChange,
  placeholder,
  icon,
  trailing,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  icon: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const [suggestions, setSuggestions] = useState<AutocompleteResult[]>([]);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  useEffect(() => {
    if (value.trim().length < 3) return setSuggestions([]);
    const c = new AbortController();
    const t = setTimeout(async () => {
      try {
        setSuggestions(await autocomplete(value, c.signal));
        setOpen(true);
      } catch {
        /* ignore */
      }
    }, 350);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [value]);

  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">{icon}</span>
        <Input
          className={`pl-9 ${trailing ? "pr-24" : ""}`}
          placeholder={placeholder}
          value={value}
          autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
          onFocus={(e) => {
            if (suggestions.length) setOpen(true);
            // Mobile: lift the field above the on-screen keyboard once it opens.
            if (window.matchMedia("(max-width: 768px)").matches) {
              const el = e.currentTarget;
              setTimeout(
                () => el.scrollIntoView({ block: "center", behavior: "smooth" }),
                350
              );
            }
          }}
        />
        {trailing && (
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</div>
        )}
      </div>
      {open && suggestions.length > 0 && (
        <ul className="scroll-thin absolute z-[1200] mt-1 max-h-52 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {suggestions.map((s, i) => (
            <li key={i}>
              <button
                type="button"
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
                onClick={() => {
                  onChange(s.label);
                  setOpen(false);
                }}
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="line-clamp-2 text-slate-700">{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function TripPlanner({
  originLabel,
  originIsCurrent = true,
  loading,
  onSubmit,
}: {
  originLabel: string;
  originIsCurrent?: boolean;
  loading: boolean;
  onSubmit: (v: PlannerValues) => void;
}) {
  // Default the "From" to match how the driver started: current location (GPS)
  // or a manually-entered place (prefilled, editable).
  const [fromGps, setFromGps] = useState(originIsCurrent);
  const [fromText, setFromText] = useState(originIsCurrent ? "" : originLabel);
  const [destination, setDestination] = useState("");
  const [departure, setDeparture] = useState(defaultDateTime());
  const [weight, setWeight] = useState("35000");
  const [unit, setUnit] = useState<"lb" | "kg">("lb");
  const [interval, setInterval] = useState<10 | 25 | 50>(25);
  const [err, setErr] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const w = parseFloat(weight);
    if (!fromGps && !fromText.trim()) return setErr("Enter a starting point, or use your location.");
    if (!destination.trim()) return setErr("Enter a destination.");
    if (isNaN(w) || w <= 0) return setErr("Load weight must be positive.");
    onSubmit({
      originMode: fromGps ? "gps" : "manual",
      origin: fromText.trim(),
      destination: destination.trim(),
      departureIso: new Date(departure).toISOString(),
      weight: w,
      unit,
      interval,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* From / To, Google-Maps style */}
      <div className="space-y-2">
        <Label>From</Label>
        {fromGps ? (
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="h-3 w-3 shrink-0 rounded-full bg-blue-500 ring-4 ring-blue-500/25" />
              <span className="truncate text-sm font-medium text-slate-700">
                Your current location
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFromGps(false)}
              className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-sky-600 hover:text-sky-700"
            >
              <Pencil className="h-3 w-3" /> Enter manually
            </button>
          </div>
        ) : (
          <LocationField
            value={fromText}
            onChange={setFromText}
            placeholder="Starting point"
            icon={<MapPin className="h-4 w-4 text-slate-400" />}
            trailing={
              <button
                type="button"
                onClick={() => {
                  setFromGps(true);
                  setFromText("");
                }}
                className="flex items-center gap-1 rounded-md bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-600 hover:bg-sky-100"
              >
                <LocateFixed className="h-3 w-3" /> My location
              </button>
            }
          />
        )}

        <Label>To</Label>
        <LocationField
          value={destination}
          onChange={setDestination}
          placeholder="Where to?"
          icon={<MapPin className="h-4 w-4 text-slate-400" />}
        />
      </div>

      <div>
        <Label htmlFor="dep">Departure</Label>
        <div className="relative">
          <CalendarClock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            id="dep"
            type="datetime-local"
            className="pl-9"
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="w">Load weight</Label>
          <div className="relative">
            <Weight className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              id="w"
              type="number"
              min="1"
              step="any"
              className="pl-9"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="u">Unit</Label>
          <Select id="u" value={unit} onChange={(e) => setUnit(e.target.value as "lb" | "kg")}>
            <option value="lb">Pounds</option>
            <option value="kg">Kilograms</option>
          </Select>
        </div>
      </div>

      <div>
        <Label htmlFor="iv">
          <span className="inline-flex items-center gap-1">
            <Ruler className="h-3 w-3" /> Sampling interval
          </span>
        </Label>
        <Select
          id="iv"
          value={interval}
          onChange={(e) => setInterval(parseInt(e.target.value) as 10 | 25 | 50)}
        >
          <option value={10}>Every 10 miles</option>
          <option value={25}>Every 25 miles</option>
          <option value={50}>Every 50 miles</option>
        </Select>
      </div>

      {err && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{err}</p>
      )}

      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Finding routes…
          </>
        ) : (
          <>
            <Search className="h-4 w-4" /> Find Routes
          </>
        )}
      </Button>
    </form>
  );
}
