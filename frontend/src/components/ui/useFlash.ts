import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Success message that clears itself after `durationMs`, or as soon as the
 * next action calls `clear()`. Prevents stale "Salvo." banners lingering.
 */
export function useFlash(durationMs = 4000) {
  const [message, setMessage] = useState("");
  const timer = useRef<number | undefined>(undefined);

  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    setMessage("");
  }, []);

  const flash = useCallback((text: string) => {
    window.clearTimeout(timer.current);
    setMessage(text);
    if (text) timer.current = window.setTimeout(() => setMessage(""), durationMs);
  }, [durationMs]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { message, flash, clear };
}
