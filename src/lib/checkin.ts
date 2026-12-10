import { useEffect, useRef, useState } from "react";

import { watchReadings, type Reading } from "@/lib/location";
import { supabase } from "@/lib/supabase";

/** A clock that ticks, so "time left" stays current. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export type Timing = { phase: "before" | "open" | "late" | "over"; label: string };

/** "2 h 4 min", "45 min". */
export function formatSpan(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 60_000));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  return `${minutes} min`;
}

export function sessionTiming(session: { starts_at: string; ends_at: string; late_extension_minutes: number }, now: number): Timing {
  const start = new Date(session.starts_at).getTime();
  const end = new Date(session.ends_at).getTime();
  const lateEnd = end + session.late_extension_minutes * 60_000;
  if (now < start) return { phase: "before", label: `Starts in ${formatSpan(start - now)}` };
  if (now <= end) return { phase: "open", label: `${formatSpan(end - now)} left` };
  if (now <= lateEnd) return { phase: "late", label: `Late window: ${formatSpan(lateEnd - now)} left` };
  return { phase: "over", label: "Time is up" };
}

export function formatDistance(meters: number | null, far: boolean): string {
  if (far) return "more than 5 km";
  if (meters === null) return "unknown";
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

export type LiveDistance = {
  forSession: string | null;
  status: "locating" | "ready" | "denied" | "unavailable";
  accuracy: number | null;
  distance: number | null;
  far: boolean;
  within: boolean | null;
  radius: number | null;
  maxAccuracy: number | null;
  error: string | null;
};

export type LiveDistanceHandle = LiveDistance & {
  /** The best fresh GPS reading from the last few seconds, or null when there is none yet. */
  getReading: () => Reading | null;
};

const INITIAL: LiveDistance = {
  forSession: null,
  status: "locating",
  accuracy: null,
  distance: null,
  far: false,
  within: null,
  radius: null,
  maxAccuracy: null,
  error: null,
};

const FRESH_MS = 25_000;
const BEST_WINDOW_MS = 20_000;
const CHECK_EVERY_MS = 20_000;

/**
 * Follows the phone's GPS while a session is on screen. It keeps the most accurate recent reading
 * (so attendance is submitted with the best location the phone can give) and asks the server how far
 * the venue is. The venue's coordinates never reach the phone, and the server rounds the distance to 10 m.
 */
export function useLiveDistance(sessionId: string | null): LiveDistanceHandle {
  const [state, setState] = useState<LiveDistance>(INITIAL);
  const bestRef = useRef<Reading | null>(null);
  const unsupported = typeof navigator !== "undefined" && !navigator.geolocation;

  useEffect(() => {
    bestRef.current = null;
    if (!sessionId || !navigator.geolocation) return undefined;

    let lastSent = 0;
    let lastShown = 0;
    let busy = false;
    let stopped = false;

    async function check() {
      const reading = bestRef.current;
      if (!reading || busy || stopped) return;
      busy = true;
      lastSent = Date.now();
      try {
        const { data, error } = await supabase.rpc("session_distance", {
          p_session_id: sessionId,
          p_lat: reading.lat,
          p_lng: reading.lng,
          p_accuracy: reading.accuracy,
        });
        if (stopped) return;
        if (error) {
          setState((previous) => ({ ...previous, forSession: sessionId, status: "ready", error: error.message }));
          return;
        }
        const result = data as { distance_m: number | null; far: boolean; within: boolean; radius_m: number; max_accuracy_m: number };
        setState((previous) => ({
          forSession: sessionId,
          status: "ready",
          accuracy: previous.accuracy ?? reading.accuracy,
          distance: result.distance_m,
          far: result.far,
          within: result.within,
          radius: result.radius_m,
          maxAccuracy: result.max_accuracy_m,
          error: null,
        }));
      } finally {
        busy = false;
      }
    }

    const stop = watchReadings(
      (reading) => {
        const best = bestRef.current;
        if (!best || reading.accuracy <= best.accuracy || reading.receivedAt - best.receivedAt > BEST_WINDOW_MS) bestRef.current = reading;
        const now = Date.now();
        if (now - lastShown > 1_500) {
          lastShown = now;
          const shown = bestRef.current;
          setState((previous) => ({
            ...previous,
            forSession: sessionId,
            accuracy: shown ? shown.accuracy : previous.accuracy,
            status: previous.status === "denied" || previous.status === "unavailable" ? "locating" : previous.status,
          }));
        }
        if (now - lastSent > CHECK_EVERY_MS) void check();
      },
      (kind) => {
        if (!stopped && !bestRef.current) setState({ ...INITIAL, forSession: sessionId, status: kind });
      },
    );
    const timer = window.setInterval(() => {
      if (Date.now() - lastSent > CHECK_EVERY_MS) void check();
    }, CHECK_EVERY_MS);

    return () => {
      stopped = true;
      stop();
      window.clearInterval(timer);
    };
  }, [sessionId]);

  const base: LiveDistance = unsupported
    ? { ...INITIAL, forSession: sessionId, status: "unavailable" }
    : state.forSession === sessionId
      ? state
      : { ...INITIAL, forSession: sessionId };

  return {
    ...base,
    getReading: () => {
      const best = bestRef.current;
      return best && Date.now() - best.receivedAt <= FRESH_MS ? best : null;
    },
  };
}
