import { useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ArrowRight, BookOpen, CalendarCheck, ClipboardList, Copy, GraduationCap, MapPin, Plus, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/rollcall/empty-state";
import { EditClassButton } from "@/components/rollcall/class-edit";
import { DeviceRequests } from "@/components/rollcall/device-requests";
import { PhotoAvatar } from "@/components/rollcall/photo-avatar";
import { Dialog, FormField, Pill, RecordsBlock, type Row } from "@/components/rollcall/records-ui";
import { SessionAttendanceDialog } from "@/components/rollcall/session-attendance";
import { useAuth } from "@/lib/auth";
import { useConfirm } from "@/lib/confirm";
import { useDeleteSession, useUpdateSession } from "@/lib/cr-actions";
import {
  useClassStudents,
  useCourses,
  useCreateClass,
  useCreateSession,
  useCrStats,
  useDecideLate,
  useDecideMembership,
  useLateRecords,
  useMyClass,
  useRegenerateCode,
  useSaveCourse,
  useSessionAction,
  useSetCourseStatus,
  useSessions,
  useUpdateProfile,
  type CourseRow,
  type SessionRow,
} from "@/lib/cr-data";
import { formatDate, formatDateTime } from "@/lib/format";
import { usePhotoUrls } from "@/lib/photo";
import { useResetStudentPassword } from "@/lib/password-reset";
import { isValidLateExtension } from "@/lib/rollcall-validation";

export function CrScreens({ section, onNavigate }: { section: string; onNavigate: (section: string) => void }) {
  switch (section) {
    case "overview":
      return <CrOverview onNavigate={onNavigate} />;
    case "my-class":
      return <MyClassScreen />;
    case "class-students":
      return <StudentsScreen />;
    case "courses":
      return <CoursesScreen />;
    case "sessions":
      return <SessionsScreen />;
    case "late-attendance":
      return <LateScreen />;
    case "cr-profile":
      return <ProfileScreen />;
    default:
      return null;
  }
}

function FormMessage({ text }: { text: string }) {
  return text ? (
    <p className="rc-form-notice" role="alert">
      {text}
    </p>
  ) : null;
}

function formValue(data: FormData, name: string): string {
  return String(data.get(name) ?? "").trim();
}


function autoCloseTime(session: SessionRow): string {
  const closesAt = new Date(new Date(session.ends_at).getTime() + session.late_extension_minutes * 60_000);
  return closesAt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function timeRange(session: SessionRow): string {
  const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const late = session.late_extension_minutes > 0 ? ` (+${session.late_extension_minutes} min late)` : "";
  return `${time(session.starts_at)}–${time(session.ends_at)}${late}`;
}

/* ---------- Overview ---------- */

function CrOverview({ onNavigate }: { onNavigate: (section: string) => void }) {
  const stats = useCrStats();
  const cls = useMyClass();
  const metrics: [string, number | undefined, string][] = [
    ["Total students", stats.data?.total_students, "Verified in your class"],
    ["Total courses", stats.data?.total_courses, "Active and archived"],
    ["Attendance sessions", stats.data?.attendance_sessions, "Created so far"],
    ["Pending verification", stats.data?.pending_verification, "Students awaiting you"],
    ["Late attendance pending", stats.data?.pending_late, "Submissions to review"],
  ];
  return (
    <>
      <div className="rc-metric-grid">
        {metrics.map(([label, value, note]) => (
          <div className="rc-metric" key={label}>
            <span className="rc-eyebrow">{label.toUpperCase()}</span>
            <strong>{value ?? (stats.isLoading ? "…" : "—")}</strong>
            <span className="rc-metric-footnote">{stats.error ? "Could not load" : note}</span>
          </div>
        ))}
      </div>
      <FormMessage text={stats.error ? `Statistics could not be loaded. ${stats.error.message}` : ""} />
      <section className="rc-overview-lower">
        <div className="rc-section-block">
          <div className="rc-section-title">
            <div>
              <p className="rc-eyebrow">WORKSPACE</p>
              <h2>Class overview</h2>
            </div>
          </div>
          {cls.isLoading ? (
            <p className="rc-muted-copy">Loading your class…</p>
          ) : cls.data ? (
            <p className="rc-muted-copy">
              {cls.data.name} · {cls.data.department}, {cls.data.programme}, {cls.data.level} · {cls.data.academic_session}, {cls.data.semester}
            </p>
          ) : (
            <EmptyState icon={GraduationCap} title="Your class is waiting to be set up" description="Create your class group to get a registration code for your students." />
          )}
        </div>
        <div className="rc-section-block rc-quick-actions">
          <p className="rc-eyebrow">QUICK LINKS</p>
          <div className="rc-quick-list">
            {[
              ["Manage students", "class-students"],
              ["Create an attendance session", "sessions"],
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

/* ---------- My class + registration code ---------- */

function MyClassScreen() {
  const cls = useMyClass();
  const profile = useAuth().account?.profile ?? null;
  const create = useCreateClass();
  const regenerate = useRegenerateCode();
  const confirmAction = useConfirm();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const accepted = await confirmAction({
      title: `Create “${formValue(data, "name")}”?`,
      message: "You can manage only one class group, and its details cannot be edited afterwards in this version. Please check them carefully.",
      confirmLabel: "Create class group",
    });
    if (!accepted) return;
    setMessage("");
    create.mutate(
      {
        name: formValue(data, "name"),
        department: formValue(data, "department"),
        programme: formValue(data, "programme"),
        level: formValue(data, "level"),
        academicSession: formValue(data, "academicSession"),
        semester: formValue(data, "semester"),
      },
      { onSuccess: () => setOpen(false), onError: (error) => setMessage(error.message) },
    );
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage("Could not copy automatically. Select the code and copy it manually.");
    }
  }

  async function regenerateCode() {
    const accepted = await confirmAction({
      title: "Generate a new registration code?",
      message: "The old code stops working immediately. Students who have not registered yet will need the new one.",
      confirmLabel: "Generate new code",
    });
    if (!accepted) return;
    setMessage("");
    regenerate.mutate(undefined, { onError: (error) => setMessage(error.message) });
  }

  if (cls.isLoading) return <p className="rc-muted-copy">Loading your class…</p>;
  if (cls.error) return <FormMessage text={`Your class could not be loaded. ${cls.error.message}`} />;

  const group = cls.data;
  return (
    <>
      <div className="rc-class-layout">
        <section className="rc-section-block rc-class-summary">
          <div className="rc-section-title">
            <div>
              <p className="rc-eyebrow">CLASS GROUP</p>
              <h2>{group ? group.name : "Not set up"}</h2>
            </div>
            {group ? <EditClassButton group={group} /> : <span className="rc-status-label">No class yet</span>}
          </div>
          {group ? (
            <dl className="rc-detail-grid">
              {[
                ["Department", group.department],
                ["Programme", group.programme],
                ["Level", group.level],
                ["Academic session", group.academic_session],
                ["Semester", group.semester],
                ["Created", formatDate(group.created_at)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="rc-label">{(label ?? "").toUpperCase()}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <>
              <p className="rc-muted-copy">A class representative manages exactly one class group. Set yours up to get a registration code.</p>
              <Button type="button" className="rc-button rc-button-primary" onClick={() => setOpen(true)}>
                <Plus aria-hidden="true" /> Create class group
              </Button>
            </>
          )}
        </section>
        <section className="rc-section-block rc-code-panel">
          <div>
            <p className="rc-eyebrow">REGISTRATION CODE</p>
            <h2 className="rc-code-value">{group?.code ?? "Not available"}</h2>
            <p className="rc-muted-copy">
              {group?.code ? `Share this with your students so they can register. Last changed ${formatDateTime(group.code_rotated_at)}.` : "A unique code is issued when you save a class group."}
            </p>
          </div>
          <div className="rc-code-actions">
            <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={!group?.code} onClick={() => group?.code && void copyCode(group.code)}>
              <Copy aria-hidden="true" /> {copied ? "Copied" : "Copy code"}
            </Button>
            <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={!group?.code || regenerate.isPending} onClick={regenerateCode}>
              {regenerate.isPending ? "Generating…" : "Regenerate"}
            </Button>
          </div>
        </section>
      </div>
      <FormMessage text={open ? "" : message} />
      <DeviceRequests />
      {open && (
        <Dialog title="Create class group" eyebrow="YOUR CLASS" onClose={() => setOpen(false)}>
          <form className="rc-dialog-form" onSubmit={submit}>
            <FormField label="CLASS GROUP NAME" name="name" />
            <FormField label="DEPARTMENT" name="department" defaultValue={profile?.department ?? ""} />
            <FormField label="PROGRAMME" name="programme" defaultValue={profile?.programme ?? ""} />
            <FormField label="LEVEL" name="level" defaultValue={profile?.level ?? ""} />
            <FormField label="ACADEMIC SESSION" name="academicSession" defaultValue={profile?.academic_session ?? ""} />
            <FormField label="SEMESTER" name="semester" defaultValue={profile?.semester ?? ""} />
            <FormMessage text={message} />
            <div className="rc-dialog-actions">
              <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="rc-button rc-button-primary" disabled={create.isPending}>
                {create.isPending ? "Saving…" : "Create class group"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/* ---------- Students ---------- */

/* 

function StudentsScreen() {
  const { data, isLoading, error } = useClassStudents();
  const decide = useDecideMembership();
  const reset = useResetStudentPassword();
  const confirmAction = useConfirm();
  const [message, setMessage] = useState("");
  const [issued, setIssued] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function act(id: string, verify: boolean) {
    const name = data?.find((student) => student.id === id)?.full_name ?? "this student";
    const accepted = await confirmAction({
      title: verify ? `Verify ${name}?` : `Reject ${name}?`,
      message: verify ? "They will be able to see your courses and mark attendance." : "They will lose access to your class and cannot mark attendance.",
      confirmLabel: verify ? "Verify" : "Reject",
    });
    if (!accepted) return;
    setMessage("");
    decide.mutate({ id, verify }, { onError: (failure) => setMessage(failure.message) });
  }

  async function resetPassword(id: string, name: string) {
    const accepted = await confirmAction({
      title: `Reset the password for ${name}?`,
      message: "Their current password stops working immediately. You will be shown a temporary password to give them.",
      confirmLabel: "Reset password",
    });
    if (!accepted) return;
    setMessage("");
    reset.mutate(id, {
      onSuccess: (password) => {
        setCopied(false);
        setIssued({ name, password });
      },
      onError: (failure) => setMessage(failure.message),
    });
  }

  async function copyPassword(password: string) {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setMessage("Could not copy automatically. Select the password and copy it manually.");
    }
  }

  const rows: Row[] = (data ?? []).map((student) => ({
    key: student.id,
    status: student.status,
    text: `${student.full_name} ${student.matric_number ?? ""}`,
    cells: [
      student.full_name,
      student.matric_number ?? "—",
      formatDate(student.created_at),
      <Pill key="s" status={student.status} />,
      <span key="a" className="rc-row-actions">
        {student.status !== "verified" && (
          <Button type="button" className="rc-button rc-button-primary rc-row-button" disabled={decide.isPending} onClick={() => void act(student.id, true)}>
            Verify
          </Button>
        )}
        {student.status !== "rejected" && (
          <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" disabled={decide.isPending} onClick={() => void act(student.id, false)}>
            Reject
          </Button>
        )}
        {student.status === "verified" && (
          <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" disabled={reset.isPending} onClick={() => void resetPassword(student.id, student.full_name)}>
            Reset password
          </Button>
        )}
      </span>,
    ],
  }));

  return (
    <>
      <FormMessage text={issued ? "" : message} />
      <RecordsBlock
        columns={["Student name", "Matric number", "Registration date", "Verification status", "Actions"]}
        rows={rows}
        loading={isLoading}
        error={error}
        statusOptions={["pending", "verified", "rejected"]}
        empty={{ icon: Users, title: "No students yet", description: "Students appear here after they register with your class code." }}
      />
      {issued && (
        <Dialog title={`Temporary password for ${issued.name}`} eyebrow="PASSWORD RESET" onClose={() => setIssued(null)}>
          <p className="rc-muted-copy">This is shown only once. Give it to the student privately. They should sign in with it, then change it from their profile.</p>
          <div className="rc-credential">
            <span className="rc-label">TEMPORARY PASSWORD</span>
            <h2 className="rc-code-value">{issued.password}</h2>
          </div>
          <FormMessage text={message} />
          <div className="rc-dialog-actions">
            <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => void copyPassword(issued.password)}>
              <Copy aria-hidden="true" /> {copied ? "Copied" : "Copy password"}
            </Button>
            <Button type="button" className="rc-button rc-button-primary" onClick={() => setIssued(null)}>
              Done
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
*/


/* ---------- Students ---------- */

function StudentsScreen() {
  const { data, isLoading, error } = useClassStudents();
  const photos = usePhotoUrls((data ?? []).map((student) => student.photo_path));
  const decide = useDecideMembership();
  const reset = useResetStudentPassword();
  const confirmAction = useConfirm();
  const [message, setMessage] = useState("");
  const [issued, setIssued] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [viewing, setViewing] = useState<{ name: string; matric: string | null; url: string } | null>(null);

  async function act(id: string, verify: boolean) {
    const name = data?.find((student) => student.id === id)?.full_name ?? "this student";
    const accepted = await confirmAction({
      title: verify ? `Verify ${name}?` : `Reject ${name}?`,
      message: verify ? "They will be able to see your courses and mark attendance." : "They will lose access to your class and cannot mark attendance.",
      confirmLabel: verify ? "Verify" : "Reject",
    });
    if (!accepted) return;
    setMessage("");
    decide.mutate({ id, verify }, { onError: (failure) => setMessage(failure.message) });
  }

  async function resetPassword(id: string, name: string) {
    const accepted = await confirmAction({
      title: `Reset the password for ${name}?`,
      message: "Their current password stops working immediately. You will be shown a temporary password to give them.",
      confirmLabel: "Reset password",
    });
    if (!accepted) return;
    setMessage("");
    reset.mutate(id, {
      onSuccess: (password) => {
        setCopied(false);
        setIssued({ name, password });
      },
      onError: (failure) => setMessage(failure.message),
    });
  }

  async function copyPassword(password: string) {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setMessage("Could not copy automatically. Select the password and copy it manually.");
    }
  }

  const rows: Row[] = (data ?? []).map((student) => {
    const url = student.photo_path ? (photos.data?.[student.photo_path] ?? null) : null;
    return {
      key: student.id,
      status: student.status,
      text: `${student.full_name} ${student.matric_number ?? ""}`,
      cells: [
        <div key="p">
          <PhotoAvatar url={url} name={student.full_name} size="sm" onClick={url ? () => setViewing({ name: student.full_name, matric: student.matric_number, url }) : undefined} />
          {!student.photo_path && <div className="rc-cell-muted">No photo</div>}
        </div>,
        student.full_name,
        student.matric_number ?? "—",
        formatDate(student.created_at),
        <Pill key="s" status={student.status} />,
        <span key="a" className="rc-row-actions">
          {student.status !== "verified" && (
            <Button type="button" className="rc-button rc-button-primary rc-row-button" disabled={decide.isPending || !student.photo_path} onClick={() => act(student.id, true)}>
              Verify
            </Button>
          )}
          {student.status !== "rejected" && (
            <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" disabled={decide.isPending} onClick={() => act(student.id, false)}>
              Reject
            </Button>
          )}
          {student.status === "verified" && (
            <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" disabled={reset.isPending} onClick={() => resetPassword(student.id, student.full_name)}>
              Reset password
            </Button>
          )}
        </span>,
      ],
    };
  });

  return (
    <>
      <FormMessage text={issued ? "" : message} />
            <DeviceRequests />
      <RecordsBlock
        columns={["Photo", "Student name", "Matric number", "Registration date", "Verification status", "Actions"]}
        rows={rows}
        loading={isLoading}
        error={error}
        statusOptions={["pending", "verified", "rejected"]}
        empty={{ icon: Users, title: "No students yet", description: "Students appear here after they register with your class code." }}
      />
      {viewing && (
        <Dialog title={viewing.name} eyebrow="PROFILE PHOTO" onClose={() => setViewing(null)}>
          <img className="rc-photo-large" src={viewing.url} alt={`Photo of ${viewing.name}`} />
          <p className="rc-muted-copy">
            {viewing.matric ? `${viewing.matric}. ` : ""}Check that this is the classmate you know, then verify them from the list.
          </p>
          <div className="rc-dialog-actions">
            <Button type="button" className="rc-button rc-button-primary" onClick={() => setViewing(null)}>
              Close
            </Button>
          </div>
        </Dialog>
      )}
      {issued && (
        <Dialog title={`Temporary password for ${issued.name}`} eyebrow="PASSWORD RESET" onClose={() => setIssued(null)}>
          <p className="rc-muted-copy">This is shown only once. Give it to the student privately. They should sign in with it, then change it from their profile.</p>
          <div className="rc-credential">
            <span className="rc-label">TEMPORARY PASSWORD</span>
            <h2 className="rc-code-value">{issued.password}</h2>
          </div>
          <FormMessage text={message} />
          <div className="rc-dialog-actions">
            <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => void copyPassword(issued.password)}>
              <Copy aria-hidden="true" /> {copied ? "Copied" : "Copy password"}
            </Button>
            <Button type="button" className="rc-button rc-button-primary" onClick={() => setIssued(null)}>
              Done
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}


/* ---------- Courses ---------- */

function CoursesScreen() {
  const courses = useCourses();
  const cls = useMyClass();
  const save = useSaveCourse();
  const setStatus = useSetCourseStatus();
  const confirmAction = useConfirm();
  const [editing, setEditing] = useState<CourseRow | "new" | null>(null);
  const [message, setMessage] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cls.data || !editing) return;
    const data = new FormData(event.currentTarget);
    setMessage("");
    save.mutate(
      {
        ...(editing !== "new" ? { id: editing.id } : {}),
        classId: cls.data.id,
        code: formValue(data, "code"),
        title: formValue(data, "title"),
        semester: formValue(data, "semester"),
        description: formValue(data, "description"),
      },
      { onSuccess: () => setEditing(null), onError: (error) => setMessage(error.message) },
    );
  }

  async function toggle(course: CourseRow) {
    const archiving = course.status === "active";
    if (archiving) {
      const accepted = await confirmAction({
        title: `Archive ${course.code}?`,
        message: "It will no longer appear in students' course lists and you cannot start new sessions for it until you restore it. Existing records are kept.",
        confirmLabel: "Archive course",
      });
      if (!accepted) return;
    }
    setMessage("");
    setStatus.mutate({ id: course.id, status: archiving ? "archived" : "active" }, { onError: (error) => setMessage(error.message) });
  }

  const rows: Row[] = (courses.data ?? []).map((course) => ({
    key: course.id,
    status: course.status,
    text: `${course.code} ${course.title}`,
    cells: [
      course.code,
      course.title,
      course.semester,
      course.session_count,
      <Pill key="s" status={course.status} />,
      <span key="a" className="rc-row-actions">
        <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" onClick={() => { setMessage(""); setEditing(course); }}>
          Edit
        </Button>
        <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" disabled={setStatus.isPending} onClick={() => void toggle(course)}>
          {course.status === "active" ? "Archive" : "Restore"}
        </Button>
      </span>,
    ],
  }));

  if (!cls.isLoading && !cls.data) {
    return <EmptyState icon={GraduationCap} title="Set up your class first" description="Create your class group in “My class” before adding courses." />;
  }

  const current = editing && editing !== "new" ? editing : null;
  return (
    <>
      <div className="rc-toolbar">
        <Button type="button" className="rc-button rc-button-primary" disabled={!cls.data} onClick={() => { setMessage(""); setEditing("new"); }}>
          <Plus aria-hidden="true" /> Create course
        </Button>
      </div>
      <FormMessage text={editing ? "" : message} />
      <RecordsBlock
        columns={["Course code", "Course title", "Semester", "Attendance sessions", "Status", "Actions"]}
        rows={rows}
        loading={courses.isLoading}
        error={courses.error}
        statusOptions={["active", "archived"]}
        empty={{ icon: BookOpen, title: "No courses yet", description: "Create your first course to start taking attendance." }}
      />
      {editing && (
        <Dialog title={current ? "Edit course" : "Create course"} eyebrow="COURSE" onClose={() => setEditing(null)}>
          <form className="rc-dialog-form" onSubmit={submit}>
            <FormField label="COURSE CODE" name="code" defaultValue={current?.code ?? ""} />
            <FormField label="COURSE TITLE" name="title" defaultValue={current?.title ?? ""} />
            <FormField label="SEMESTER" name="semester" defaultValue={current?.semester ?? cls.data?.semester ?? ""} />
            <label className="rc-field" htmlFor="course-description">
              <span className="rc-label">DESCRIPTION (OPTIONAL)</span>
              <textarea id="course-description" name="description" className="rc-textarea" rows={3} maxLength={1000} defaultValue={current?.description ?? ""} />
            </label>
            <FormMessage text={message} />
            <div className="rc-dialog-actions">
              <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" className="rc-button rc-button-primary" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save course"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/* ---------- Attendance sessions ---------- */

type Place = { lat: number; lng: number; accuracy: number };

function toTimeInput(iso: string): string {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** "Week 3" -> "3". Older sessions with other titles give an empty box so the CR picks a week. */
function weekOf(title: string | undefined): string {
  const match = /^Week (\d{1,2})$/.exec(title ?? "");
  return match?.[1] ?? "";
}

function SessionsScreen() {
  const sessions = useSessions();
  const courses = useCourses();
  const action = useSessionAction();
  const remove = useDeleteSession();
  const confirmAction = useConfirm();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<SessionRow | null>(null);
  const [viewing, setViewing] = useState<SessionRow | null>(null);
  const [checking, setChecking] = useState<SessionRow | null>(null);
  const [message, setMessage] = useState("");

  const activeCourses = (courses.data ?? []).filter((course) => course.status === "active");

  async function run(session: SessionRow, kind: "open" | "close") {
    const accepted = await confirmAction(
      kind === "close"
        ? {
            title: "Close this session?",
            message: "Students who have not submitted will be marked absent. This cannot be undone.",
            confirmLabel: "Close session",
          }
        : {
            title: `Open “${session.title}”?`,
            message: "Verified students will be notified and can start submitting attendance right away.",
            confirmLabel: "Open session",
          },
    );
    if (!accepted) return;
    setMessage("");
    action.mutate({ id: session.id, action: kind }, { onError: (error) => setMessage(error.message) });
  }

  async function removeSession(session: SessionRow) {
    const accepted = await confirmAction({
      title: `Delete “${session.title}”?`,
      message: "This session has not opened yet, so no attendance is lost. This cannot be undone.",
      confirmLabel: "Delete session",
    });
    if (!accepted) return;
    setMessage("");
    remove.mutate(session.id, { onError: (error) => setMessage(error.message) });
  }

  const rows: Row[] = (sessions.data ?? []).map((session) => ({
    key: session.id,
    status: session.status,
    text: `${session.course_code} ${session.title}`,
    cells: [
      session.course_code,
      <div key="t">
        {session.title}
        <div className="rc-cell-muted">
          {session.venue ? `${session.venue} · ` : ""}
          {session.submissions} submitted
          {session.status !== "closed" && ` · closes automatically at ${autoCloseTime(session)}`}
        </div>
      </div>,
      formatDate(session.session_date),
      timeRange(session),
      <Pill key="s" status={session.status} />,
      <span key="a" className="rc-row-actions">
        {session.status === "scheduled" && (
          <>
            <Button type="button" className="rc-button rc-button-primary rc-row-button" disabled={action.isPending} onClick={() => run(session, "open")}>
              Open
            </Button>
            <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" onClick={() => setEditing(session)}>
              Edit
            </Button>
            <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" disabled={remove.isPending} onClick={() => removeSession(session)}>
              Delete
            </Button>
          </>
        )}
        {session.status === "open" && (
          <Button type="button" className="rc-button rc-button-primary rc-row-button" disabled={action.isPending} onClick={() => run(session, "close")}>
            Close
          </Button>
        )}
        {session.status !== "scheduled" && (
          <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" onClick={() => setChecking(session)}>
            Attendance
          </Button>
        )}
        {session.status !== "closed" && (
          <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" onClick={() => setViewing(session)}>
            PIN / QR
          </Button>
        )}
      </span>,
    ],
  }));

  return (
    <>
      <div className="rc-toolbar">
        <Button type="button" className="rc-button rc-button-primary" disabled={activeCourses.length === 0} onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" /> Create session
        </Button>
      </div>
      {!courses.isLoading && activeCourses.length === 0 && <p className="rc-muted-copy">Create an active course first, then you can start an attendance session.</p>}
      <FormMessage text={message} />
      <RecordsBlock
        columns={["Course", "Session title", "Date", "Attendance window", "Status", "Actions"]}
        rows={rows}
        loading={sessions.isLoading}
        error={sessions.error}
        statusOptions={["scheduled", "open", "closed"]}
        empty={{ icon: CalendarCheck, title: "No attendance sessions yet", description: "Create a session, then open it when class starts." }}
      />
      {(creating || editing) && (
        <CreateSessionDialog
          courses={activeCourses}
          session={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
      {viewing && <CredentialsDialog session={viewing} onClose={() => setViewing(null)} />}
      {checking && <SessionAttendanceDialog session={checking} onClose={() => setChecking(null)} />}
    </>
  );
}

function CreateSessionDialog({ courses, session, onClose }: { courses: CourseRow[]; session?: SessionRow | null | undefined; onClose: () => void }) {
  const create = useCreateSession();
  const update = useUpdateSession();
  const [place, setPlace] = useState<Place | null>(session ? { lat: session.ref_lat, lng: session.ref_lng, accuracy: 0 } : null);
  const [locationText, setLocationText] = useState(session ? "Using the saved location. Capture again only if you want to change it." : "");
  const [extension, setExtension] = useState(String(session?.late_extension_minutes ?? 15));
  const [message, setMessage] = useState("");
  const saving = create.isPending || update.isPending;

  function capture() {
    if (!navigator.geolocation) {
      setLocationText("Location access is not available in this browser.");
      return;
    }
    setLocationText("Requesting device location…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPlace({ lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy });
        setLocationText(`Location captured · accuracy ±${Math.round(position.coords.accuracy)} m`);
      },
      () => setLocationText("Location could not be captured. Check browser permission and try again."),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const date = formValue(data, "date");
    const starts = new Date(`${date}T${formValue(data, "start")}`);
    const ends = new Date(`${date}T${formValue(data, "end")}`);
    const lateMinutes = Number(extension);
    const radius = Number(formValue(data, "radius"));
    const method = formValue(data, "method");
    const venue = formValue(data, "venue");
    if (venue.length < 1 || venue.length > 80) return setMessage("Enter the venue, for example LT3 (80 characters at most).");
    const week = Number(formValue(data, "week"));

    if (!place) return setMessage("Capture your location first. It becomes the attendance reference point.");
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) return setMessage("The end time must be after the start time.");
    if (!isValidLateExtension(lateMinutes)) return setMessage("Choose a late attendance extension from 0 to 60 minutes.");
    if (!Number.isInteger(radius) || radius < 10 || radius > 1000) return setMessage("Enter a GPS radius between 10 and 1000 metres.");
    if (method !== "qr" && method !== "pin" && method !== "qr_pin") return setMessage("Choose an attendance method.");
    if (!Number.isInteger(week) || week < 1 || week > 52) return setMessage("Enter the week number, from 1 to 52.");

    setMessage("");
    const payload = {
      courseId: formValue(data, "course"),
      venue,
      title: `Week ${week}`,
      description: formValue(data, "description"),
      sessionDate: date,
      startsAt: starts.toISOString(),
      endsAt: ends.toISOString(),
      method,
      lat: place.lat,
      lng: place.lng,
      radius,
      lateMinutes,
    } as const;
    const handlers = { onSuccess: onClose, onError: (error: Error) => setMessage(error.message) };
    if (session) update.mutate({ id: session.id, ...payload }, handlers);
    else create.mutate(payload, handlers);
  }

  return (
    <Dialog title={session ? "Edit attendance session" : "Create attendance session"} eyebrow={session ? "EDIT SESSION" : "NEW SESSION"} onClose={onClose}>
      <form className="rc-dialog-form" onSubmit={submit}>
        <label className="rc-field" htmlFor="session-course">
          <span className="rc-label">COURSE</span>
          <select id="session-course" name="course" className="rc-select" required defaultValue={session?.course_id ?? ""}>
            <option value="" disabled>
              Select a course
            </option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.code} · {course.title}
              </option>
            ))}
          </select>
        </label>
        <FormField label="VENUE" name="venue" placeholder="e.g. LT3" defaultValue={session?.venue ?? ""} />
        <FormField label="WEEK" name="week" type="number" min={1} max={52} placeholder="e.g. 3" defaultValue={weekOf(session?.title)} />
        <FormField label="SESSION DATE" name="date" type="date" defaultValue={session?.session_date ?? ""} />
        <div className="rc-dialog-two">
          <FormField label="START TIME" name="start" type="time" defaultValue={session ? toTimeInput(session.starts_at) : ""} />
          <FormField label="END TIME" name="end" type="time" defaultValue={session ? toTimeInput(session.ends_at) : ""} />
        </div>
        <div className="rc-dialog-two">
          <FormField label="GPS RADIUS (METRES)" name="radius" type="number" min={10} max={1000} defaultValue={String(session?.radius_m ?? 100)} />
          <label className="rc-field" htmlFor="late-extension">
            <span className="rc-label">LATE EXTENSION (MINUTES)</span>
            <Input id="late-extension" className="rc-input" type="number" min={0} max={60} step={1} value={extension} onChange={(event) => setExtension(event.target.value)} required />
          </label>
        </div>
        <label className="rc-field" htmlFor="attendance-method">
          <span className="rc-label">ATTENDANCE METHOD</span>
          <select id="attendance-method" name="method" className="rc-select" defaultValue={session?.method ?? "qr_pin"}>
            <option value="qr">QR code</option>
            <option value="pin">PIN</option>
            <option value="qr_pin">QR code and PIN</option>
          </select>
        </label>
        <label className="rc-field" htmlFor="session-description">
          <span className="rc-label">DESCRIPTION (OPTIONAL)</span>
          <textarea id="session-description" name="description" className="rc-textarea" rows={2} maxLength={1000} defaultValue={session?.description ?? ""} />
        </label>
        <div className="rc-location-capture">
          <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={capture}>
            <MapPin aria-hidden="true" /> Capture device location
          </Button>
          <span>{locationText || "Stand where class is held. Students must be within the radius of this point."}</span>
        </div>
        {session && <p className="rc-muted-copy">Saving creates a new PIN and QR code for this session.</p>}
        <FormMessage text={message} />
        <div className="rc-dialog-actions">
          <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="rc-button rc-button-primary" disabled={saving}>
            {saving ? "Saving…" : session ? "Save changes" : "Create session"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function CredentialsDialog({ session, onClose }: { session: SessionRow; onClose: () => void }) {
  return (
    <Dialog title={session.title} eyebrow="ATTENDANCE CREDENTIALS" onClose={onClose}>
      <p className="rc-muted-copy">Show the QR code or read out the PIN in class. Do not post them anywhere students can reach before class.</p>
      {session.pin && (
        <div className="rc-credential">
          <span className="rc-label">SESSION PIN</span>
          <strong className="rc-pin">{session.pin}</strong>
        </div>
      )}
      {session.qr_token && (
        <div className="rc-credential">
          <span className="rc-label">QR CODE</span>
          <div className="rc-qr-box">
            <QRCodeSVG value={`rollcall:${session.id}:${session.qr_token}`} size={220} />
          </div>
        </div>
      )}
      {session.status === "scheduled" && <p className="rc-muted-copy">The session is not open yet. Students can only submit after you open it.</p>}
      <div className="rc-dialog-actions">
        <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onClose}>
          Close
        </Button>
      </div>
    </Dialog>
  );
}

/* ---------- Late attendance ---------- */

function LateScreen() {
  const { data, isLoading, error } = useLateRecords();
  const decide = useDecideLate();
  const confirmAction = useConfirm();
  const [message, setMessage] = useState("");

  async function act(id: string, accept: boolean) {
    const name = data?.find((record) => record.id === id)?.student_name ?? "this student";
    const accepted = await confirmAction({
      title: accept ? `Accept late attendance for ${name}?` : `Reject late attendance for ${name}?`,
      message: accept ? "They will be marked present (late)." : "They will not be counted as present for this session.",
      confirmLabel: accept ? "Accept" : "Reject",
    });
    if (!accepted) return;
    setMessage("");
    decide.mutate({ id, accept }, { onError: (failure) => setMessage(failure.message) });
  }

  const rows: Row[] = (data ?? []).map((record) => ({
    key: record.id,
    status: record.status,
    text: `${record.student_name} ${record.matric_number ?? ""} ${record.course_code} ${record.session_title}`,
    cells: [
      record.student_name,
      record.matric_number ?? "—",
      record.course_code,
      record.session_title,
      formatDateTime(record.submitted_at),
      <Pill key="s" status={record.status} />,
      record.status === "late_pending" ? (
        <span key="a" className="rc-row-actions">
          <Button type="button" className="rc-button rc-button-primary rc-row-button" disabled={decide.isPending} onClick={() => void act(record.id, true)}>
            Accept
          </Button>
          <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" disabled={decide.isPending} onClick={() => void act(record.id, false)}>
            Reject
          </Button>
        </span>
      ) : (
        <span key="a" className="rc-cell-muted">
          Decided
        </span>
      ),
    ],
  }));

  return (
    <>
      <FormMessage text={message} />
      <RecordsBlock
        columns={["Student", "Matric number", "Course", "Session", "Submitted", "Status", "Actions"]}
        rows={rows}
        loading={isLoading}
        error={error}
        statusOptions={["late_pending", "present_late", "rejected"]}
        empty={{ icon: ClipboardList, title: "No late submissions", description: "Late attendance appears here when a student submits inside your late window." }}
      />
    </>
  );
}

/* ---------- Profile ---------- */

function ProfileScreen() {
  const auth = useAuth();
  const profile = auth.account?.profile ?? null;
  const update = useUpdateProfile();
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);

  if (!profile) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    const data = new FormData(event.currentTarget);
    setMessage("");
    setSaved(false);
    update.mutate(
      {
        id: profile.id,
        full_name: formValue(data, "fullName"),
        department: formValue(data, "department"),
        programme: formValue(data, "programme"),
        level: formValue(data, "level"),
        academic_session: formValue(data, "academicSession"),
        semester: formValue(data, "semester"),
      },
      {
        onSuccess: () => {
          setSaved(true);
          void auth.refresh();
        },
        onError: (error) => setMessage(error.message),
      },
    );
  }

  return (
    <section className="rc-section-block rc-profile-panel">
      <div className="rc-section-title">
        <div>
          <p className="rc-eyebrow">ACCOUNT DETAILS</p>
          <h2>Profile information</h2>
        </div>
      </div>
      <form onSubmit={submit}>
        <div className="rc-profile-grid">
          <FormField label="FULL NAME" name="fullName" defaultValue={profile.full_name} />
          <label className="rc-field">
            <span className="rc-label">EMAIL ADDRESS</span>
            <Input className="rc-input" value={profile.email ?? ""} disabled readOnly />
          </label>
          <label className="rc-field">
            <span className="rc-label">MATRIC / OFFICIAL ID</span>
            <Input className="rc-input" value={profile.matric_number ?? ""} disabled readOnly />
          </label>
          <FormField label="DEPARTMENT" name="department" defaultValue={profile.department ?? ""} />
          <FormField label="PROGRAMME" name="programme" defaultValue={profile.programme ?? ""} />
          <FormField label="LEVEL" name="level" defaultValue={profile.level ?? ""} />
          <FormField label="ACADEMIC SESSION" name="academicSession" defaultValue={profile.academic_session ?? ""} />
          <FormField label="SEMESTER" name="semester" defaultValue={profile.semester ?? ""} />
        </div>
        <FormMessage text={message} />
        {saved && <p className="rc-muted-copy">Profile saved.</p>}
        <div className="rc-code-actions">
          <Button type="submit" className="rc-button rc-button-primary" disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </section>
  );
}
