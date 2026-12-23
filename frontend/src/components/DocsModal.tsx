import { X } from "lucide-react";

export default function DocsModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="scroll-thin max-h-[85vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-navy">
            How RouteGuard AI works
          </h2>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm leading-relaxed text-slate-700">
          <Section title="1. Route generation">
            Three distinct driving routes are produced via OSRM. When native
            alternatives are unavailable, a documented perpendicular
            via-waypoint fallback coaxes OSRM into genuinely different — but
            still real-road — routes (validated against absurd detours). Route
            geometry is never fabricated.
          </Section>
          <Section title="2. Weather checkpoint sampling">
            Each route's real geometry is walked using per-segment distance and
            duration annotations. Checkpoints are placed every 10 / 25 / 50
            miles (your choice), including origin and destination. Each
            checkpoint's arrival time = departure + travel time to that point
            (variable speed). Weather is queried at that arrival time — not at
            departure for every point.
          </Section>
          <Section title="3. Unit normalization">
            Open-Meteo returns km/h, mm and cm. We convert to mph (×0.621371),
            in/hr (mm ÷ 25.4) and in/hr (cm ÷ 2.54). Hourly accumulation is used
            as the hourly rate and labelled as such.
          </Section>
          <Section title="4. Risk classification">
            Wind, rain and snow are each classified against fixed thresholds.
            The checkpoint's base risk is the single worst hazard (never
            averaged). Load rules then apply: wind ≥ 55 mph = NO TRAVEL for all;
            45–54 mph with load &gt; 30,000 lb → NO TRAVEL; 35–44 mph with load
            &gt; 40,000 lb → SEVERE.
          </Section>
          <Section title="5. Route aggregation">
            Each segment between checkpoints is assigned the risk of its
            downstream checkpoint, so per-category miles sum exactly to the
            route distance (including the partial final segment). Average risk
            is distance-weighted on a 0–4 scale.
          </Section>
          <Section title="6. Recommendation (lexicographic)">
            Routes are ranked strictly by: (1) fewest SEVERE miles, (2) fewest
            HIGH miles, (3) lowest distance-weighted average risk, (4) shortest
            travel time. A route with zero NO-TRAVEL miles always outranks any
            route containing NO-TRAVEL segments. If all routes contain
            NO-TRAVEL segments, none is declared safe.
          </Section>
          <Section title="7. Forecast heatmap slider">
            The 0–48h slider re-evaluates the corridor at departure + N hours
            using a pre-computed per-checkpoint forecast matrix (no refetch).
            Times outside the forecast window are shown as unavailable rather
            than invented.
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="mb-1 font-bold text-navy">{title}</h3>
      <p className="text-slate-600">{children}</p>
    </div>
  );
}
