import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, ClipboardList, MapPin, QrCode } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChangePasswordForm } from "@/components/rollcall/change-password";
import { AttendanceResultCard, SessionCheckinCard } from "@/components/rollcall/checkin-card";
import { DeviceSection } from "@/components/rollcall/device-tools";
import { EmptyState } from "@/components/rollcall/empty-state";
import { PhotoAvatar } from "@/components/rollcall/photo-avatar";
import { PhotoSection } from "@/components/rollcall/photo-tools";
import { Pill, RecordsBlock, type Row } from "@/components/rollcall/records-ui";
import { useAuth } from "@/lib/auth";
import { sessionTiming, useLiveDistance, useNow } from "@/lib/checkin";
import { clearCheckinLink, peekCheckinLink } from "@/lib/deeplink";
import { useConfirm } from "@/lib/confirm";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import { getPasskeyAssertion } from "@/lib/passkey";
import { usePhotoUrl } from "@/lib/photo";
import {
  useHistory,
  useOpenSessions,
  useStudentClass,
  useStudentCourses,
  useStudentStats,
  useSubmitAttendance,
} from "@/lib/student-data";

export function StudentScreens({ section, onNavigate }: { section: string; onNavigate: (section: string) => void }) {
  switch (section) {
    case "overview":
      return <StudentOverview onNavigate={onNavigate} />;
    case "mark-attendance":
      return <MarkAttendance />;
    case "my-courses":
      return <MyCourses />;
    case "history":
      return <History />;
    case "student-profile":
      return (
        <>
          <PhotoSection />
          <DeviceSection />
          <StudentProfile />
          <ChangePasswordForm />
        </>
      );
    default:
      return null;
  }
}

function Notice({ text, tone = "error" }: { text: string; tone?: "error" | "success" }) {
  return text ? (
    <p className="rc-form-notice" role={tone === "error" ? "alert" : "status"}>
      {text}
    </p>
  ) : null;
}

/* ---------- Overview ---------- */

function StudentOverview({ onNavigate }: { onNavigate: (section: string) => void }) {
  const profile = useAuth().account?.profile ?? null;
  const cls = useStudentClass();
  const stats = useStudentStats();
  const history = useHistory();
  const recent = (history.data ?? []).slice(0, 5);
  const photoUrl = usePhotoUrl(profile?.photo_path);

  return (
    <>
      <div className="rc-identity-strip">
        <div className="rc-identity-person">
          <PhotoAvatar url={photoUrl} name={profile?.full_name ?? ""} size="md" />
          <div>
            <span className="rc-eyebrow">STUDENT</span>
            <strong>{profile?.full_name ?? "—"}</strong>
          </div>
        </div>
        <div>
          <span className="rc-eyebrow">MATRIC NUMBER</span>
          <strong>{profile?.matric_number ?? "—"}</strong>
        </div>
        <div>
          <span className="rc-eyebrow">CLASS GROUP</span>
          <strong>{cls.data?.name ?? "—"}</strong>
        </div>
      </div>
      <div className="rc-metric-grid rc-metric-grid-student">
        <div className="rc-metric">
          <span className="rc-eyebrow">REGISTERED COURSES</span>
          <strong>{stats.data ? stats.data.registered_courses : stats.isLoading ? "…" : "—"}</strong>
          <span className="rc-metric-footnote">{stats.error ? "Could not load" : "Active in your class"}</span>
        </div>
        <div className="rc-metric">
          <span className="rc-eyebrow">ATTENDANCE RATE</span>
          <strong>{stats.data ? (stats.data.attendance_rate === null ? "—" : `${stats.data.attendance_rate}%`) : stats.isLoading ? "…" : "—"}</strong>
          <span className="rc-metric-footnote">{stats.data?.attendance_rate === null ? "No finalized sessions yet" : "Accepted of finalized sessions"}</span>
        </div>
      </div>
      <Notice text={stats.error ? `Statistics could not be loaded. ${stats.error.message}` : ""} />
      <section className="rc-overview-lower">
        <div className="rc-section-block">
          <div className="rc-section-title">
            <div>
              <p className="rc-eyebrow">WORKSPACE</p>
              <h2>Attendance overview</h2>
            </div>
          </div>
          {history.isLoading ? (
            <p className="rc-muted-copy">Loading your records…</p>
          ) : recent.length === 0 ? (
            <EmptyState icon={CalendarDays} title="No attendance records yet" description="Your records appear here after your first attendance session." />
          ) : (
            <ul className="rc-activity-rows">
              {recent.map((row) => (
                <li key={row.id}>
                  <div>
                    <strong>
                      {row.course_code} · {row.session_title}
                    </strong>
                    <span className="rc-muted-copy">{formatDate(row.session_date)}</span>
                  </div>
                  <Pill status={row.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rc-section-block rc-quick-actions">
          <p className="rc-eyebrow">QUICK LINKS</p>
          <div className="rc-quick-list">
            {[
              ["Mark attendance", "mark-attendance"],
              ["View my courses", "my-courses"],
            ].map(([label, target]) => (
              <Button key={target} type="button" variant="ghost" className="rc-quick-link" onClick={() => onNavigate(target ?? "overview")}>
                {label}
                <ArrowRight aria-hidden="true" />
              </Button>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

/* ---------- Mark attendance ---------- */

type QrPayload = { sessionId: string; token: string };

function parseQr(text: string): QrPayload | null {
  const parts = text.trim().split(":");
  if (parts.length !== 3 || parts[0] !== "rollcall" || !parts[1] || !parts[2]) return null;
  return { sessionId: parts[1], token: parts[2] };
}

function QrScanner({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const resultRef = useRef(onResult);
  const [error, setError] = useState("");

  useEffect(() => {
    resultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");

    async function start() {
      try {
        const { default: jsQR } = await import("jsqr");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const video = videoRef.current;
        if (!video || stopped) return;
        video.srcObject = stream;
        await video.play();
        const tick = () => {
          if (stopped) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (context) {
              context.drawImage(video, 0, 0, canvas.width, canvas.height);
              const image = context.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(image.data, image.width, image.height);
              if (code?.data) {
                resultRef.current(code.data);
                return;
              }
            }
          }
          frame = window.requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setError("The camera is blocked or unavailable. Allow camera permission, or use the PIN if your class representative gave you one.");
      }
    }
    void start();

    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <div className="rc-scanner">
      {error ? <Notice text={error} /> : <video ref={videoRef} className="rc-scanner-video" muted playsInline />}
      <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onClose}>
        Cancel scan
      </Button>
    </div>
  );
}

function MarkAttendance() {
  const sessions = useOpenSessions();
  const history = useHistory();
  const submit = useSubmitAttendance();
  const confirmAction = useConfirm();
  const [selectedId, setSelectedId] = useState(() => peekCheckinLink()?.session ?? "");
  const [pin, setPin] = useState(() => peekCheckinLink()?.pin ?? "");
  useEffect(() => {
    clearCheckinLink();
  }, []);
  const [qrToken, setQrToken] = useState("");
  const [scanning, setScanning] = useState(false);
  const [stage, setStage] = useState("");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  const open = useMemo(() => sessions.data ?? [], [sessions.data]);
  const selected = open.find((session) => session.id === selectedId) ?? open[0] ?? null;
  const submittedRow = selected ? (history.data ?? []).find((row) => row.session_id === selected.id) : undefined;
  const alreadySubmitted = Boolean(submittedRow);
  const now = useNow(30_000);
  const live = useLiveDistance(alreadySubmitted ? null : (selected?.id ?? null));
  const timing = selected ? sessionTiming(selected, now) : null;
  const accuracyOk = Boolean(selected && live.accuracy !== null && live.accuracy <= selected.max_accuracy_m);
  const needsPin = selected ? selected.method !== "qr" : false;
  const needsQr = selected ? selected.method !== "pin" : false;

  const handleScan = useCallback(
    (text: string) => {
      setScanning(false);
      const payload = parseQr(text);
      if (!payload) {
        setMessage("That QR code is not a RollCall Pro attendance code.");
        return;
      }
      if (!open.some((session) => session.id === payload.sessionId)) {
        setMessage("That QR code is for a session that is not open for you.");
        return;
      }
      setSelectedId(payload.sessionId);
      setQrToken(payload.token);
      setMessage("");
    },
    [open],
  );

  async function send() {
    if (!selected) return;
    setMessage("");
    setSuccess(false);
    if (needsPin && !/^\d{6}$/.test(pin.trim())) {
      setMessage("Enter the 6-digit PIN.");
      return;
    }
    if (needsQr && !qrToken) {
      setMessage("Scan the QR code first.");
      return;
    }
    const accepted = await confirmAction({
      title: "Submit attendance?",
      message: `You are marking attendance for ${selected.course_code} · ${selected.title}. Your location will be checked once, and you cannot submit again for this session.`,
      confirmLabel: "Submit",
    });
    if (!accepted) return;
    const reading = live.getReading();
    if (!reading) {
      setMessage("Your location is not ready yet. Wait until the GPS accuracy appears, then try again.");
      return;
    }
    if (reading.accuracy > selected.max_accuracy_m) {
      setMessage(`Your GPS accuracy (±${Math.round(reading.accuracy)} m) is too weak. It must be ±${selected.max_accuracy_m} m or better. Move outside or near a window and wait a few seconds.`);
      return;
    }
    try {
      setStage("Verifying your device…");
      const assertion = await getPasskeyAssertion();
      setStage("Submitting…");
      const result = await submit.mutateAsync({
        assertion,
        sessionId: selected.id,
        pin: needsPin ? pin.trim() : "",
        qrToken: needsQr ? qrToken : "",
        lat: reading.lat,
        lng: reading.lng,
        accuracy: reading.accuracy,
        positionTime: reading.timestamp,
      });
      setSuccess(result.ok);
      setMessage(result.message);
      if (result.ok) {
        setPin("");
        setQrToken("");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setStage("");
    }
  }

  if (sessions.isLoading) return <p className="rc-muted-copy">Checking for active sessions…</p>;
  if (sessions.error) return <Notice text={`Sessions could not be loaded. ${sessions.error.message}`} />;

  if (!selected) {
    return (
      <section className="rc-section-block rc-mark-attendance">
        <EmptyState icon={CalendarDays} title="No active attendance sessions" description="When your class representative opens a session, it will appear here." />
      </section>
    );
  }

  return (
    <section className="rc-section-block rc-mark-attendance">
      <label className="rc-field" htmlFor="open-session">
        <span className="rc-label">ACTIVE SESSION</span>
        <select
          id="open-session"
          className="rc-select"
          value={selected.id}
          onChange={(event) => {
            setSelectedId(event.target.value);
            setQrToken("");
            setMessage("");
          }}
        >
          {open.map((session) => (
            <option key={session.id} value={session.id}>
              {session.course_code} · {session.title}
            </option>
          ))}
        </select>
      </label>
      <SessionCheckinCard session={selected} live={live} now={now} />

      {alreadySubmitted ? (
             submittedRow ? <AttendanceResultCard submittedAt={submittedRow.submitted_at} decidedAt={submittedRow.decided_at} status={submittedRow.status} distance={submittedRow.distance_m} /> : null
      ) : (
        <>
          {needsQr && (
            <div className="rc-attendance-methods">
              {scanning ? (
                <QrScanner onResult={handleScan} onClose={() => setScanning(false)} />
              ) : (
                <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => { setMessage(""); setScanning(true); }}>
                  <QrCode aria-hidden="true" /> {qrToken ? "QR code scanned. Scan again" : "Scan QR code"}
                </Button>
              )}
              {needsPin && <span className="rc-attendance-or">AND ENTER THE PIN</span>}
            </div>
          )}
          <div className="rc-attendance-entry">
            {needsPin && (
              <label className="rc-field" htmlFor="attendance-pin">
                <span className="rc-label">SESSION PIN</span>
                <Input id="attendance-pin" className="rc-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} placeholder="6 digits" />
              </label>
            )}
            <Button type="button" className="rc-button rc-button-primary" disabled={Boolean(stage) || submit.isPending || !accuracyOk || timing?.phase === "before" || timing?.phase === "over"} onClick={() => void send()}>
              {stage || (accuracyOk ? "Submit attendance" : "Waiting for GPS accuracy…")}
            </Button>
          </div>
        </>
      )}
      <Notice text={success && alreadySubmitted ? "" : message} tone={success ? "success" : "error"} />
      <div className="rc-data-disclaimer">
        <MapPin aria-hidden="true" /> Your location is used while this screen is open to show your distance, and again when you press Submit. Only the Submit location is saved.
      </div>
    </section>
  );
}

/* ---------- My courses ---------- */

function MyCourses() {
  const { data, isLoading, error } = useStudentCourses();
  const rows: Row[] = (data ?? []).map((course) => ({
    key: course.course_id,
    text: `${course.course_code} ${course.course_title}`,
    cells: [
      course.course_code,
      course.course_title,
      course.course_semester,
      course.sessions_total === 0 ? "—" : `${Math.round((100 * course.sessions_accepted) / course.sessions_total)}%`,
      `${course.sessions_accepted} of ${course.sessions_total}`,
    ],
  }));
  return (
    <RecordsBlock
      columns={["Course code", "Course title", "Semester", "Attendance", "Accepted sessions"]}
      rows={rows}
      loading={isLoading}
      error={error}
      empty={{ icon: BookOpen, title: "No courses yet", description: "Courses created by your class representative appear here." }}
    />
  );
}

/* ---------- History ---------- */

function History() {
  const { data, isLoading, error } = useHistory();
  const rows: Row[] = (data ?? []).map((row) => ({
    key: row.id,
    status: row.status,
    text: `${row.course_code} ${row.session_title}`,
    cells: [`${row.course_code}`, row.session_title, row.venue ?? "—", formatDate(row.session_date), formatDateTime(row.submitted_at), <Pill key="s" status={row.status} />],
  }));
  return (
    <RecordsBlock
      columns={["Course", "Session", "Venue", "Date", "Submitted", "Attendance status"]}
      rows={rows}
      loading={isLoading}
      error={error}
      statusOptions={["present", "late_pending", "present_late", "rejected", "absent"]}
      empty={{ icon: ClipboardList, title: "No attendance records yet", description: "Your records appear here after a session you attended or missed is closed." }}
    />
  );
}

/* ---------- Profile (read-only) ---------- */

function StudentProfile() {
  const profile = useAuth().account?.profile ?? null;
  const cls = useStudentClass();
  const fields: [string, string][] = [
    ["Full name", profile?.full_name ?? "—"],
    ["Matric number", profile?.matric_number ?? "—"],
    ["Department", cls.data?.department ?? "—"],
    ["Programme", cls.data?.programme ?? "—"],
    ["Level", cls.data?.level ?? "—"],
    ["Class group", cls.data?.name ?? "—"],
    ["Class representative", cls.data?.cr_name ?? "—"],
    ["Academic session", cls.data ? `${cls.data.academic_session}, ${cls.data.semester}` : "—"],
  ];
  return (
    <section className="rc-section-block rc-profile-panel">
      <div className="rc-section-title">
        <div>
          <p className="rc-eyebrow">ACCOUNT DETAILS</p>
          <h2>Profile information</h2>
        </div>
        <span className="rc-status-label">{humanize("read only")}</span>
      </div>
      <div className="rc-profile-grid">
        {fields.map(([label, value]) => (
          <label key={label} className="rc-field">
            <span className="rc-label">{label.toUpperCase()}</span>
            <Input className="rc-input" value={value} disabled readOnly />
          </label>
        ))}
      </div>
      <p className="rc-muted-copy">Your department, programme and level come from your class group. Ask your class representative if something is wrong.</p>
    </section>
  );
}
