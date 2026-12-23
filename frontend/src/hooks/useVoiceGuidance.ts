import { useCallback, useEffect, useRef } from "react";

/**
 * Spoken navigation via the browser's built-in Web Speech API (free, no paid
 * TTS). Deduplicates by key so the same instruction is never repeated, and
 * cancels speech when muted. Off by default; the caller controls `enabled`.
 */
export function useVoiceGuidance(enabled: boolean) {
  const lastKey = useRef("");
  const supported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  const speak = useCallback(
    (text: string, key: string) => {
      if (!enabled || !supported) return;
      if (key === lastKey.current) return;
      lastKey.current = key;
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1;
      u.pitch = 1;
      u.volume = 1;
      u.lang = "en-US";
      window.speechSynthesis.cancel(); // interrupt any queued line
      window.speechSynthesis.speak(u);
    },
    [enabled, supported]
  );

  // Stop talking immediately when muted, and allow re-announcing on re-enable.
  useEffect(() => {
    if (!enabled && supported) {
      window.speechSynthesis.cancel();
      lastKey.current = "";
    }
  }, [enabled, supported]);

  return { speak, supported };
}
