import {
  HeartPulse,
  Coffee,
  Clock,
  TimerReset,
  Smile,
  Meh,
  Frown,
  AlertTriangle,
  History,
} from "lucide-react";
import type { DriverSession, Fatigue } from "../../hooks/useDriverSession";
import { Button } from "../ui";

const FATIGUE: { level: Fatigue; label: string; icon: typeof Smile; tone: string }[] = [
  { level: "alert", label: "Alert", icon: Smile, tone: "text-green-600" },
  { level: "slightly", label: "Slightly tired", icon: Meh, tone: "text-yellow-600" },
  { level: "tired", label: "Tired", icon: Frown, tone: "text-orange-600" },
  { level: "very", label: "Very tired", icon: AlertTriangle, tone: "text-red-600" },
];

function fmt(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.floor(min % 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

export default function SafetyPanel({ session }: { session: DriverSession }) {
  const advice =
    session.fatigue?.level === "very"
      ? "You reported feeling very tired. Please stop at a safe location as soon as possible."
      : session.fatigue?.level === "tired"
      ? "You reported feeling tired. Consider stopping at a safe location for a break."
      : session.sinceBreakMin >= session.restIntervalMin
      ? "Your driving session has been active for an extended period. Consider taking a break."
      : null;

  return (
    <div className="space-y-3">
      {/* Session */}
      <div className="rounded-2xl bg-white p-3 shadow-card">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <HeartPulse className="h-3.5 w-3.5" /> Driving session
        </h3>
        {session.active ? (
          <div className="grid grid-cols-2 gap-2">
            <Stat icon={<Clock className="h-3.5 w-3.5" />} label="Since last break" value={fmt(session.sinceBreakMin)} />
            <Stat icon={<TimerReset className="h-3.5 w-3.5" />} label="Total session" value={fmt(session.totalMin)} />
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No active driving session. A session starts automatically when you begin navigation.
          </p>
        )}
        <Button className="mt-3 w-full bg-amber-500 hover:bg-amber-600" onClick={session.takeBreak}>
          <Coffee className="h-4 w-4" /> Mark a break taken
        </Button>
      </div>

      {advice && (
        <div className="flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-xs font-medium text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {advice}
        </div>
      )}

      {/* Fatigue self-report */}
      <div className="rounded-2xl bg-white p-3 shadow-card">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
          How alert do you feel?
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {FATIGUE.map(({ level, label, icon: Icon, tone }) => {
            const on = session.fatigue?.level === level;
            return (
              <button
                key={level}
                onClick={() => session.reportFatigue(level)}
                className={`flex items-center gap-2 rounded-lg border p-2 text-xs font-semibold transition-colors ${
                  on ? "border-navy bg-navy text-white" : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Icon className={`h-4 w-4 ${on ? "text-white" : tone}`} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Rest reminder interval */}
      <div className="rounded-2xl bg-white p-3 shadow-card">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
          Rest reminder interval
        </h3>
        <div className="flex gap-1.5">
          {[90, 120, 180, 240].map((m) => (
            <button
              key={m}
              onClick={() => session.setRestInterval(m)}
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${
                session.restIntervalMin === m
                  ? "bg-navy text-white"
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
              }`}
            >
              {m / 60}h
            </button>
          ))}
        </div>
        <p className="mt-2 text-[10px] leading-snug text-slate-400">
          A reminder timer is a safety aid only and is not proof of compliance with
          driving-hour or rest regulations.
        </p>
      </div>

      {/* Break history */}
      <div className="rounded-2xl bg-white p-3 shadow-card">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <History className="h-3.5 w-3.5" /> Break history
        </h3>
        {session.breaks.length === 0 ? (
          <p className="text-xs text-slate-400">No breaks recorded yet.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {session.breaks.slice(0, 6).map((b, i) => (
              <li key={i} className="flex justify-between text-slate-600">
                <span>Break</span>
                <span className="font-medium">
                  {new Date(b.at).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-2.5">
      <div className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        {icon}
        {label}
      </div>
      <div className="text-base font-bold text-navy">{value}</div>
    </div>
  );
}
