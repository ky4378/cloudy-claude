import { useEffect, useState } from "react";

/**
 * The current time, refreshed every `intervalMs` and exactly at `wakeAt`
 * (e.g. when a trial ends), so time-based UI flips without a reload.
 */
export function useNow(intervalMs = 60_000, wakeAt?: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  useEffect(() => {
    if (!wakeAt) return;
    const delay = wakeAt - Date.now();
    if (delay <= 0 || delay > 2_147_000_000) return;
    const id = window.setTimeout(() => setNow(Date.now()), delay + 250);
    return () => window.clearTimeout(id);
  }, [wakeAt]);
  return now;
}
