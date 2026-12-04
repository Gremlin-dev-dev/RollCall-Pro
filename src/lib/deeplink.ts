const KEY = "rollcall.checkin-link";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CheckinLink = { session: string; pin: string | null };

/** The link a class representative shares: it opens the student's check-in for one session. */
export function sessionLink(sessionId: string, pin?: string | null): string {
  const url = new URL("/", window.location.origin);
  url.searchParams.set("session", sessionId);
  if (pin) url.searchParams.set("pin", pin);
  return url.toString();
}

/** Reads ?session= (and an optional ?pin=) from the address, keeps it for after sign-in, and cleans the address bar. */
export function captureCheckinLink(): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const session = params.get("session");
  if (!session || !UUID.test(session)) return;
  const pin = params.get("pin");
  const link: CheckinLink = { session, pin: pin && /^\d{6}$/.test(pin) ? pin : null };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(link));
  } catch {
    // storage can be blocked; the link then simply opens the app
  }
  params.delete("session");
  params.delete("pin");
  const query = params.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
}

export function peekCheckinLink(): CheckinLink | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CheckinLink>;
    if (typeof parsed.session !== "string" || !UUID.test(parsed.session)) return null;
    return { session: parsed.session, pin: typeof parsed.pin === "string" && /^\d{6}$/.test(parsed.pin) ? parsed.pin : null };
  } catch {
    return null;
  }
}

export function clearCheckinLink(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}
