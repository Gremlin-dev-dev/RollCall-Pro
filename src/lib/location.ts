export type Reading = {
  lat: number;
  lng: number;
  /** How sure the phone is, in metres (smaller is better). */
  accuracy: number;
  /** When the phone took the reading (its own clock). */
  timestamp: number;
  /** When this app received it. */
  receivedAt: number;
};

/** Follows the phone's GPS. Returns a function that stops following. */
export function watchReadings(onReading: (reading: Reading) => void, onError: (kind: "denied" | "unavailable") => void): () => void {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    onError("unavailable");
    return () => undefined;
  }
  const id = navigator.geolocation.watchPosition(
    (position) =>
      onReading({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy,
        timestamp: position.timestamp,
        receivedAt: Date.now(),
      }),
    (failure) => onError(failure.code === failure.PERMISSION_DENIED ? "denied" : "unavailable"),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/**
 * Waits for the best reading it can get: it stops as soon as the accuracy is good enough,
 * or after maxWaitMs with the best reading seen so far.
 */
export function getBestReading(targetAccuracy: number, maxWaitMs: number, onProgress?: (accuracy: number) => void): Promise<Reading> {
  return new Promise((resolve, reject) => {
    let best: Reading | null = null;
    let finished = false;
    let stop: () => void = () => undefined;
    let timer = 0;

    function finish(error?: Error) {
      if (finished) return;
      finished = true;
      stop();
      window.clearTimeout(timer);
      if (best) resolve(best);
      else reject(error ?? new Error("Could not get a location fix. Move outside or near a window and try again."));
    }

    stop = watchReadings(
      (reading) => {
        if (!best || reading.accuracy < best.accuracy) best = reading;
        onProgress?.(best.accuracy);
        if (best.accuracy <= targetAccuracy) finish();
      },
      (kind) => {
        if (kind === "denied") finish(new Error("Location access is blocked. Allow location for this site in your browser settings."));
      },
    );
    timer = window.setTimeout(() => finish(), maxWaitMs);
  });
}
