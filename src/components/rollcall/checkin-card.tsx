import { Check, Clock, KeyRound, MapPin, QrCode } from "lucide-react";

import { Pill } from "@/components/rollcall/records-ui";
import { formatDistance, sessionTiming, type LiveDistance } from "@/lib/checkin";
import type { OpenSession } from "@/lib/student-data";

const METHOD_LABEL: Record<OpenSession["method"], string> = { qr: "QR code", pin: "PIN", qr_pin: "QR code + PIN" };

function timeText(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** The live session card: venue, time left, and how far you are from the venue. */
export function SessionCheckinCard({ session, live, now }: { session: OpenSession; live: LiveDistance; now: number }) {
  const timing = sessionTiming(session, now);
  const timeTone = timing.phase === "open" ? "ok" : timing.phase === "over" ? "bad" : "warn";
  const poorAccuracy = live.accuracy !== null && live.maxAccuracy !== null && live.accuracy > live.maxAccuracy;

  let distanceChip: { tone: string; text: string };
  if (live.status === "denied") distanceChip = { tone: "warn", text: "Location is blocked. Allow it to see your distance." };
  else if (live.status === "unavailable") distanceChip = { tone: "warn", text: "Your location is not available right now." };
  else if (live.status === "locating") distanceChip = { tone: "muted", text: "Finding your location…" };
  else if (live.error) distanceChip = { tone: "warn", text: live.error };
  else distanceChip = { tone: live.within ? "ok" : "warn", text: `Distance: ${formatDistance(live.distance, live.far)} from venue` };

  return (
    <div className="rc-checkin">
      <div className="rc-chip-row">
        <span className="rc-chip rc-chip-solid">Live session · {session.title}</span>
        <span className="rc-chip">
          <MapPin aria-hidden="true" /> {session.radius_m} m radius
        </span>
      </div>
      <h2 className="rc-checkin-course">{session.course_code}</h2>
      <p className="rc-muted-copy">{session.course_title}</p>
      <p className="rc-checkin-venue">
        <MapPin aria-hidden="true" /> {session.venue ? `Venue: ${session.venue}` : "Venue not set"}
      </p>

      <div className="rc-chip-row">
        <span className={`rc-chip rc-chip-${timeTone}`}>
          <Clock aria-hidden="true" /> {timing.label}
        </span>
        <span className="rc-chip">
          {timeText(session.starts_at)} – {timeText(session.ends_at)}
        </span>
      </div>
      {timing.phase === "late" && <p className="rc-muted-copy">The session has ended. A late submission goes to your class representative for approval.</p>}

      <div className="rc-chip-row">
        <span className="rc-chip rc-chip-info">
          <KeyRound aria-hidden="true" /> Passkey check required
        </span>
        <span className="rc-chip">
          <QrCode aria-hidden="true" /> {METHOD_LABEL[session.method]}
        </span>
      </div>

      <div className="rc-chip-row">
        <span className={`rc-chip rc-chip-${distanceChip.tone}`}>
          <MapPin aria-hidden="true" /> {distanceChip.text}
        </span>
        {live.accuracy !== null && (
          <span className={`rc-chip${poorAccuracy ? " rc-chip-warn" : ""}`}>GPS accuracy: ±{Math.round(live.accuracy)} m</span>
        )}
      </div>
      {live.status === "ready" && !live.error && live.within === false && !live.far && (
        <p className="rc-muted-copy">You are outside the allowed area. Move closer to the venue before you submit.</p>
      )}
      {poorAccuracy && <p className="rc-muted-copy">Your GPS signal is weak. Move to an open area for a better reading.</p>}
    </div>
  );
}

const RESULT_TITLES: Record<string, string> = {
  present: "Attendance verified & recorded",
  late_pending: "Late submission sent for review",
  present_late: "Late attendance accepted",
  rejected: "Attendance was rejected",
  absent: "You were marked absent",
};

/** Shown whenever attendance exists for the session, whether the student submitted it or the class representative marked it. */
export function AttendanceResultCard({
  submittedAt,
  decidedAt,
  status,
  distance,
}: {
  submittedAt: string | null;
  decidedAt: string | null;
  status: string;
  distance: number | null;
}) {
  let detail = "Recorded";
  if (submittedAt) detail = `Checked in at ${timeText(submittedAt)}`;
  else if (decidedAt) detail = `Marked by your class representative at ${timeText(decidedAt)}`;
  const distanceText = submittedAt && distance !== null ? ` · ${formatDistance(Math.round(distance), false)} from the venue` : "";

  return (
    <div className="rc-checkin-result">
      <span className="rc-checkin-result-icon">
        <Check aria-hidden="true" />
      </span>
      <div>
        <h3>{RESULT_TITLES[status] ?? "Attendance recorded"}</h3>
        <p className="rc-muted-copy">
          {detail}
          {distanceText}
        </p>
      </div>
      <Pill status={status} />
    </div>
  );
}
