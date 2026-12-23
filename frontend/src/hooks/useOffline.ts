import { useEffect, useState } from "react";

/** Track online/offline status via the browser. */
export function useOffline() {
  const [online, setOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [changedAt, setChangedAt] = useState<number | null>(null);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      setChangedAt(Date.now());
    };
    const off = () => {
      setOnline(false);
      setChangedAt(Date.now());
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return { online, offline: !online, changedAt };
}
