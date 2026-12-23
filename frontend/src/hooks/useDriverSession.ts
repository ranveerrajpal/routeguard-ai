import { useCallback, useEffect, useState } from "react";

export type Fatigue = "alert" | "slightly" | "tired" | "very";

interface Break {
  at: number;
  note?: string;
}
interface SessionState {
  sessionStart: number | null;
  lastBreakAt: number | null;
  breaks: Break[];
  fatigue: { level: Fatigue; at: number } | null;
  restIntervalMin: number;
  snoozeUntil: number | null;
}

const KEY = "rg_driver_session";
const DEFAULT: SessionState = {
  sessionStart: null,
  lastBreakAt: null,
  breaks: [],
  fatigue: null,
  restIntervalMin: 180,
  snoozeUntil: null,
};

function load(): SessionState {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULT;
  }
}

/**
 * Self-reported driver wellness + session tracking (fully local, no backend).
 * Reminders are SAFETY GUIDANCE only — never presented as legal compliance.
 */
export function useDriverSession() {
  const [s, setS] = useState<SessionState>(load);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(s));
  }, [s]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(t);
  }, []);

  const startSession = useCallback(() => {
    setS((p) =>
      p.sessionStart
        ? p
        : { ...p, sessionStart: Date.now(), lastBreakAt: Date.now(), snoozeUntil: null }
    );
  }, []);

  const endSession = useCallback(() => {
    setS((p) => ({ ...p, sessionStart: null, lastBreakAt: null, snoozeUntil: null }));
  }, []);

  const takeBreak = useCallback(() => {
    setS((p) => ({
      ...p,
      breaks: [{ at: Date.now() }, ...p.breaks].slice(0, 50),
      lastBreakAt: Date.now(),
      snoozeUntil: null,
      fatigue: null,
    }));
  }, []);

  const snooze = useCallback((min = 15) => {
    setS((p) => ({ ...p, snoozeUntil: Date.now() + min * 60000 }));
  }, []);

  const reportFatigue = useCallback((level: Fatigue) => {
    setS((p) => ({ ...p, fatigue: { level, at: Date.now() } }));
  }, []);

  const setRestInterval = useCallback((min: number) => {
    setS((p) => ({ ...p, restIntervalMin: min }));
  }, []);

  const sinceBreakMin = s.lastBreakAt ? (now - s.lastBreakAt) / 60000 : 0;
  const totalMin = s.sessionStart ? (now - s.sessionStart) / 60000 : 0;
  const snoozed = s.snoozeUntil != null && now < s.snoozeUntil;

  const reminderDue =
    s.sessionStart != null &&
    !snoozed &&
    (sinceBreakMin >= s.restIntervalMin ||
      s.fatigue?.level === "tired" ||
      s.fatigue?.level === "very");

  return {
    ...s,
    now,
    active: s.sessionStart != null,
    sinceBreakMin,
    totalMin,
    reminderDue,
    startSession,
    endSession,
    takeBreak,
    snooze,
    reportFatigue,
    setRestInterval,
  };
}

export type DriverSession = ReturnType<typeof useDriverSession>;
