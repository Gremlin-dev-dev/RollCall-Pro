import { useEffect, useState } from "react";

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

/**
 * Watches the phone's location while a session is on screen and asks the server how far the venue is.
 * The venue's coordinates never reach the phone, and the server rounds the distance to 10 m.
 */
export function useLiveDistance(sessionId: string | null): LiveDistance {
  const [state, setState] = useState<LiveDistance>(INITIAL);
  const unsupported = typeof navigator !== "undefined" && !navigator.geolocation;

  useEffect(() => {
    if (!sessionId || !navigator.geolocation) return undefined;

    let latest: GeolocationPosition | null = null;
    let lastSent = 0;
    let busy = false;
    let stopped = false;

    async function check() {
      const position = latest;
      if (!position || busy || stopped) return;
      busy = true;
      lastSent = Date.now();
      const { latitude, longitude, accuracy } = position.coords;
      try {
        const { data, error } = await supabase.rpc("session_distance", { p_session_id: sessionId, p_lat: latitude, p_lng: longitude });
        if (stopped) return;
        if (error) {
          setState((previous) => ({ ...previous, forSession: sessionId, status: "ready", accuracy, error: error.message }));
          return;
        }
        const result = data as { distance_m: number | null; far: boolean; within: boolean; radius_m: number; max_accuracy_m: number };
        setState({
          forSession: sessionId,
          status: "ready",
          accuracy,
          distance: result.distance_m,
          far: result.far,
          within: result.within,
          radius: result.radius_m,
          maxAccuracy: result.max_accuracy_m,
          error: null,
        });
      } finally {
        busy = false;
      }
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        latest = position;
        if (Date.now() - lastSent > 15_000) void check();
      },
      (failure) => {
        if (!stopped) setState({ ...INITIAL, forSession: sessionId, status: failure.code === failure.PERMISSION_DENIED ? "denied" : "unavailable" });
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    );
    const timer = window.setInterval(() => {
      if (Date.now() - lastSent > 15_000) void check();
    }, 15_000);

    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(timer);
    };
  }, [sessionId]);

  if (unsupported) return { ...INITIAL, forSession: sessionId, status: "unavailable" };
  return state.forSession === sessionId ? state : { ...INITIAL, forSession: sessionId };
}
