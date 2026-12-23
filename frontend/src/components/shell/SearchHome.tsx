import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Search, X, MapPin, Fuel, BedDouble, SquareParking, Wrench, Loader2 } from "lucide-react";
import { autocomplete } from "../../lib/api";
import type { AutocompleteResult } from "../../lib/types";
import type { Section } from "../../lib/sections";

const SERVICES: { label: string; icon: typeof Fuel; section: Section; color: string }[] = [
  { label: "Fuel", icon: Fuel, section: "fuel", color: "#0ea5e9" },
  { label: "Parking", icon: SquareParking, section: "stops", color: "#6366f1" },
  { label: "Hotels", icon: BedDouble, section: "stops", color: "#a855f7" },
  { label: "Roadside", icon: Wrench, section: "roadside", color: "#f59e0b" },
];

export default function SearchHome({
  onPickDestination,
  onPickService,
  onOpenChange,
}: {
  onPickDestination: (label: string, lat: number, lon: number) => void;
  onPickService: (section: Section) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<AutocompleteResult[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
    onOpenChange?.(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (q.trim().length < 3) {
      setResults([]);
      return;
    }
    const c = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await autocomplete(q, c.signal));
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [q]);

  return (
    <>
      {/* Collapsed search pill */}
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-full border border-slate-700/60 bg-slate-900/90 px-4 py-3 text-left shadow-xl backdrop-blur transition-colors hover:bg-slate-800/90"
      >
        <Search className="h-5 w-5 text-sky-400" />
        <span className="text-sm font-medium text-slate-300">
          Search destination or service
        </span>
      </button>

      {/* Expanded search panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute inset-x-0 top-0 z-[10] rounded-2xl border border-slate-700/60 bg-slate-900/95 p-3 shadow-2xl backdrop-blur"
          >
            <div className="flex items-center gap-2 rounded-full border border-slate-700 bg-slate-800 px-3">
              <Search className="h-5 w-5 shrink-0 text-sky-400" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search a destination"
                className="w-full bg-transparent py-3 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
              {loading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
              <button
                onClick={() => {
                  setOpen(false);
                  setQ("");
                }}
                className="shrink-0 rounded-full p-1 text-slate-400 hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Service quick-actions */}
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {SERVICES.map((s) => (
                <button
                  key={s.label}
                  onClick={() => {
                    onPickService(s.section);
                    setOpen(false);
                    setQ("");
                  }}
                  className="flex shrink-0 items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <s.icon className="h-3.5 w-3.5" style={{ color: s.color }} />
                  {s.label}
                </button>
              ))}
            </div>

            {/* Destination results */}
            {results.length > 0 && (
              <ul className="scroll-thin mt-1 max-h-64 overflow-y-auto">
                {results.map((r, i) => (
                  <li key={i}>
                    <button
                      onClick={() => {
                        onPickDestination(r.label, r.lon, r.lat);
                        setOpen(false);
                        setQ("");
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2.5 text-left hover:bg-slate-800"
                    >
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      <span className="line-clamp-2 text-sm text-slate-200">{r.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
