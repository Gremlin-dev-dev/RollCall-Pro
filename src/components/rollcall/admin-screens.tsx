import { useState } from "react";
import { Activity, ArrowRight, ClipboardList, GraduationCap, UserRoundCheck, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/rollcall/empty-state";
import { Dialog, Pill, RecordsBlock, type Row } from "@/components/rollcall/records-ui";
import { useAuth } from "@/lib/auth";
import { useConfirm } from "@/lib/confirm";
import { sendDecisionEmail } from "@/lib/decision-email";
import {
  useActivityLogs,
  useAdminStats,
  useAllStudents,
  useApplications,
  useApprovedCrs,
  useClassGroups,
  useReviewApplication,
  useSetCrStatus,
  type ApplicationRow,
} from "@/lib/admin-data";
import { formatDate, formatDateTime, humanize } from "@/lib/format";

export function AdminScreens({ section, onNavigate }: { section: string; onNavigate: (section: string) => void }) {
  switch (section) {
    case "overview":
      return <AdminOverview onNavigate={onNavigate} />;
    case "applications":
      return <ApplicationsList />;
    case "approved-crs":
      return <ApprovedCrsList />;
    case "class-groups":
      return <ClassGroupsList />;
    case "all-students":
      return <StudentsList />;
    case "activity":
      return <ActivityList />;
    case "admin-settings":
      return <AdminSettings />;
    default:
      return null;
  }
}

/* ---------- Overview ---------- */

const METRICS: { key: keyof NonNullable<ReturnType<typeof useAdminStats>["data"]>; label: string; note: string }[] = [
  { key: "total_crs", label: "Total CRs", note: "Approved class representatives" },
  { key: "pending_applications", label: "Pending applications", note: "Awaiting your review" },
  { key: "approved_crs", label: "Approved CRs", note: "Active accounts" },
  { key: "suspended_crs", label: "Suspended CRs", note: "Access paused" },
  { key: "class_groups", label: "Class groups", note: "Created by CRs" },
  { key: "students", label: "Registered students", note: "Student accounts" },
];

function AdminOverview({ onNavigate }: { onNavigate: (section: string) => void }) {
  const stats = useAdminStats();
  const applications = useApplications();
  const recent = (applications.data ?? []).slice(0, 5);

  return (
    <>
      <div className="rc-metric-grid">
        {METRICS.map((metric) => (
          <div className="rc-metric" key={metric.key}>
            <span className="rc-eyebrow">{metric.label}</span>
            <strong>{stats.data ? stats.data[metric.key] : stats.isLoading ? "…" : "—"}</strong>
            <span className="rc-metric-footnote">{stats.error ? "Could not load" : metric.note}</span>
          </div>
        ))}
      </div>
      {stats.error && (
        <p className="rc-form-notice" role="alert">
          Statistics could not be loaded. {stats.error.message}
        </p>
      )}
      <section className="rc-overview-lower">
        <div className="rc-section-block">
          <div className="rc-section-title">
            <div>
              <p className="rc-eyebrow">WORKSPACE</p>
              <h2>Application activity</h2>
            </div>
            <span className="rc-status-label">{applications.data ? `${applications.data.length} total` : "…"}</span>
          </div>
          {applications.error ? (
            <p className="rc-form-notice" role="alert">
              Applications could not be loaded. {applications.error.message}
            </p>
          ) : applications.isLoading ? (
            <p className="rc-muted-copy">Loading applications…</p>
          ) : recent.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No CR applications yet" description="New class representative applications will appear here." />
          ) : (
            <ul className="rc-activity-rows">
              {recent.map((application) => (
                <li key={application.id}>
                  <div>
                    <strong>{application.applicant?.full_name ?? "Unknown applicant"}</strong>
                    <span className="rc-muted-copy">{formatDateTime(application.created_at)}</span>
                  </div>
                  <Pill status={application.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rc-section-block rc-quick-actions">
          <p className="rc-eyebrow">QUICK LINKS</p>
          <div className="rc-quick-list">
            <Button type="button" variant="ghost" className="rc-quick-link" onClick={() => onNavigate("applications")}>
              Review CR applications
              <ArrowRight aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" className="rc-quick-link" onClick={() => onNavigate("class-groups")}>
              View class groups
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}

/* ---------- CR applications ---------- */

function ApplicationsList() {
  const { data, isLoading, error } = useApplications();
  const [selected, setSelected] = useState<ApplicationRow | null>(null);

  const rows: Row[] = (data ?? []).map((application) => {
    const person = application.applicant;
    return {
      key: application.id,
      status: application.status,
      text: [person?.full_name, person?.email, person?.matric_number, person?.department, person?.programme].filter(Boolean).join(" "),
      cells: [
        person?.full_name ?? "—",
        person?.matric_number ?? "—",
        person?.email ?? "—",
        person?.department ?? "—",
        person?.programme ?? "—",
        person?.level ?? "—",
        formatDate(application.created_at),
        <Pill key="s" status={application.status} />,
        <Button key="a" type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" onClick={() => setSelected(application)}>
          {application.status === "pending" ? "Review" : "View"}
        </Button>,
      ],
    };
  });

  return (
    <>
      <RecordsBlock
        columns={["Applicant", "Matric / ID", "Email", "Department", "Programme", "Level", "Applied", "Status", "Actions"]}
        rows={rows}
        loading={isLoading}
        error={error}
        statusOptions={["pending", "approved", "rejected"]}
        empty={{ icon: ClipboardList, title: "No CR applications yet", description: "New class representative applications will appear here." }}
      />
      {selected && <ReviewDialog application={selected} onClose={() => setSelected(null)} />}
    </>
  );
}


/*
function ReviewDialog({ application, onClose }: { application: ApplicationRow; onClose: () => void }) {
  const review = useReviewApplication();
  const confirmAction = useConfirm();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const person = application.applicant;
  const pending = application.status === "pending";

  const details: [string, string][] = [
    ["Name", person?.full_name ?? "—"],
    ["Email", person?.email ?? "—"],
    ["Matric / ID", person?.matric_number ?? "—"],
    ["Department", person?.department ?? "—"],
    ["Programme", person?.programme ?? "—"],
    ["Level", person?.level ?? "—"],
    ["Academic session", person?.academic_session ?? "—"],
    ["Semester", person?.semester ?? "—"],
  ];

  async function decide(approve: boolean) {
    if (!approve && reason.trim().length < 3) {
      setMessage("Enter a reason for the rejection.");
      return;
    }
    const name = person?.full_name ?? "this applicant";
    const accepted = await confirmAction(
      approve
        ? {
            title: `Approve ${name}?`,
            message: "They will become a class representative and can set up their class right away.",
            confirmLabel: "Approve",
          }
        : {
            title: `Reject ${name}'s application?`,
            message: "They will be notified with the reason you entered.",
            confirmLabel: "Reject application",
          },
    );
    if (!accepted) return;
    setMessage("");
    const input = approve ? { id: application.id, approve } : { id: application.id, approve, reason: reason.trim() };
    review.mutate(input, {
      onSuccess: onClose,
      onError: (error) => setMessage(error.message),
    });
  }

  return (
    <Dialog title={pending ? "Review application" : "Application details"} eyebrow="CLASS REPRESENTATIVE" onClose={onClose}>
      <dl className="rc-detail-grid">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="rc-label">{label.toUpperCase()}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {!pending && (
        <p className="rc-muted-copy">
          {humanize(application.status)} on {formatDate(application.reviewed_at)}.{application.rejection_reason ? ` Reason: ${application.rejection_reason}` : ""}
        </p>
      )}
      {pending && rejecting && (
        <label className="rc-field" htmlFor="reject-reason">
          <span className="rc-label">REASON FOR REJECTION</span>
          <textarea id="reject-reason" className="rc-textarea" rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
      )}
      {message && (
        <p className="rc-form-notice" role="alert">
          {message}
        </p>
      )}
      <div className="rc-dialog-actions">
        <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onClose}>
          Close
        </Button>
        {pending && !rejecting && (
          <>
            <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={review.isPending} onClick={() => setRejecting(true)}>
              Reject
            </Button>
            <Button type="button" className="rc-button rc-button-primary" disabled={review.isPending} onClick={() => void decide(true)}>
              {review.isPending ? "Approving…" : "Approve"}
            </Button>
          </>
        )}
        {pending && rejecting && (
          <Button type="button" className="rc-button rc-button-primary" disabled={review.isPending} onClick={() => void decide(false)}>
            {review.isPending ? "Rejecting…" : "Confirm rejection"}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
*/

/* ---------- Approved CRs ---------- */

function ReviewDialog({ application, onClose }: { application: ApplicationRow; onClose: () => void }) {
  const review = useReviewApplication();
  const confirmAction = useConfirm();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [decided, setDecided] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const person = application.applicant;
  const pending = application.status === "pending" && !decided;
  const canResend = decided || application.status !== "pending";

  const details: [string, string][] = [
    ["Name", person?.full_name ?? "—"],
    ["Email", person?.email ?? "—"],
    ["Matric / ID", person?.matric_number ?? "—"],
    ["Department", person?.department ?? "—"],
    ["Programme", person?.programme ?? "—"],
    ["Level", person?.level ?? "—"],
    ["Academic session", person?.academic_session ?? "—"],
    ["Semester", person?.semester ?? "—"],
  ];

  async function emailApplicant(resend: boolean) {
    setEmailing(true);
    const error = await sendDecisionEmail(application.id, resend);
    setEmailing(false);
    return error;
  }

  async function afterDecision() {
    setDecided(true);
    const error = await emailApplicant(false);
    if (!error) {
      onClose();
      return;
    }
    setMessage(`The decision was saved, but the email could not be sent. ${error}`);
  }

  async function resend() {
    setMessage("");
    const error = await emailApplicant(true);
    setMessage(error ? `The email could not be sent. ${error}` : `Email sent to ${person?.email ?? "the applicant"}.`);
  }

  async function decide(approve: boolean) {
    if (!approve && reason.trim().length < 3) {
      setMessage("Enter a reason for the rejection.");
      return;
    }
    const name = person?.full_name ?? "this applicant";
    const accepted = await confirmAction(
      approve
        ? {
            title: `Approve ${name}?`,
            message: "They will become a class representative and will get an email telling them to sign in.",
            confirmLabel: "Approve",
          }
        : {
            title: `Reject ${name}'s application?`,
            message: "They will be notified with the reason you entered, and by email.",
            confirmLabel: "Reject application",
          },
    );
    if (!accepted) return;
    setMessage("");
    const input = approve ? { id: application.id, approve } : { id: application.id, approve, reason: reason.trim() };
    review.mutate(input, {
      onSuccess: () => void afterDecision(),
      onError: (error) => setMessage(error.message),
    });
  }

  return (
    <Dialog title={pending ? "Review application" : "Application details"} eyebrow="CLASS REPRESENTATIVE" onClose={onClose}>
      <dl className="rc-detail-grid">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="rc-label">{label.toUpperCase()}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {application.status !== "pending" && (
        <p className="rc-muted-copy">
          {humanize(application.status)} on {formatDate(application.reviewed_at)}.{application.rejection_reason ? ` Reason: ${application.rejection_reason}` : ""}
        </p>
      )}
      {decided && <p className="rc-muted-copy">Decision saved.</p>}
      {emailing && <p className="rc-muted-copy">Sending the email…</p>}
      {pending && rejecting && (
        <label className="rc-field" htmlFor="reject-reason">
          <span className="rc-label">REASON FOR REJECTION</span>
          <textarea id="reject-reason" className="rc-textarea" rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
      )}
      {message && (
        <p className="rc-form-notice" role="alert">
          {message}
        </p>
      )}
      <div className="rc-dialog-actions">
        <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onClose}>
          Close
        </Button>
        {canResend && (
          <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={emailing} onClick={() => void resend()}>
            {emailing ? "Sending…" : "Resend email"}
          </Button>
        )}
        {pending && !rejecting && (
          <>
            <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={review.isPending} onClick={() => setRejecting(true)}>
              Reject
            </Button>
            <Button type="button" className="rc-button rc-button-primary" disabled={review.isPending} onClick={() => decide(true)}>
              {review.isPending ? "Approving…" : "Approve"}
            </Button>
          </>
        )}
        {pending && rejecting && (
          <Button type="button" className="rc-button rc-button-primary" disabled={review.isPending} onClick={() => decide(false)}>
            {review.isPending ? "Rejecting…" : "Confirm rejection"}
          </Button>
        )}
      </div>
    </Dialog>
  );
}

/* ---------- Class groups ---------- */

function ClassGroupsList() {
  const { data, isLoading, error } = useClassGroups();
  const rows: Row[] = (data ?? []).map((group) => ({
    key: group.id,
    text: [group.name, group.department, group.programme, group.level, group.academic_session, group.cr_name].filter(Boolean).join(" "),
    cells: [
      group.name,
      group.department,
      group.level,
      group.academic_session,
      group.cr_name ?? "—",
      group.student_count,
      <Pill key="s" status={group.cr_status === "suspended" ? "suspended" : "active"} />,
    ],
  }));
  return (
    <RecordsBlock
      columns={["Class group", "Department", "Level", "Academic session", "CR responsible", "Students", "Status"]}
      rows={rows}
      loading={isLoading}
      error={error}
      empty={{ icon: GraduationCap, title: "No class groups yet", description: "A class group appears here once an approved CR sets one up." }}
    />
  );
}

/* ---------- Students ---------- */

function StudentsList() {
  const { data, isLoading, error } = useAllStudents();
  const rows: Row[] = (data ?? []).map((student) => ({
    key: student.id,
    ...(student.membership_status ? { status: student.membership_status } : {}),
    text: [student.full_name, student.matric_number, student.class_name].filter(Boolean).join(" "),
    cells: [student.full_name, student.matric_number ?? "—", student.class_name ?? "—", formatDate(student.created_at), <Pill key="s" status={student.membership_status} />],
  }));
  return (
    <RecordsBlock
      columns={["Student", "Matric number", "Class group", "Registered", "Verification status"]}
      rows={rows}
      loading={isLoading}
      error={error}
      statusOptions={["pending", "verified", "rejected"]}
      empty={{ icon: Users, title: "No registered students yet", description: "Students appear here after they register with a class code." }}
    />
  );
}

/* ---------- Activity logs ---------- */

function ActivityList() {
  const { data, isLoading, error } = useActivityLogs();
  const rows: Row[] = (data ?? []).map((log) => ({
    key: String(log.id),
    text: [humanize(log.event), log.actor_name, ...log.subjects].filter(Boolean).join(" "),
    cells: [formatDateTime(log.created_at), humanize(log.event), log.actor_name ?? "—", log.subjects.length ? log.subjects.join(", ") : "—"],
  }));
  return (
    <RecordsBlock
      columns={["Date and time", "Event", "Account", "Details"]}
      rows={rows}
      loading={isLoading}
      error={error}
      empty={{ icon: Activity, title: "No activity yet", description: "Platform events are recorded here as they happen." }}
    />
  );
}

/* ---------- Settings (read-only, truthful) ---------- */

function AdminSettings() {
  const profile = useAuth().account?.profile;
  const fields: [string, string][] = [
    ["Platform name", "RollCall Pro"],
    ["Administrator name", profile?.full_name ?? "—"],
    ["Administrator email", profile?.email ?? "—"],
  ];
  return (
    <section className="rc-section-block rc-profile-panel">
      <div className="rc-section-title">
        <div>
          <p className="rc-eyebrow">PLATFORM CONFIGURATION</p>
          <h2>Settings</h2>
        </div>
        <span className="rc-status-label">Read only</span>
      </div>
      <div className="rc-profile-grid">
        {fields.map(([label, value]) => (
          <label key={label} className="rc-field">
            <span className="rc-label">{label.toUpperCase()}</span>
            <Input className="rc-input" value={value} disabled readOnly />
          </label>
        ))}
      </div>
      <p className="rc-muted-copy">
        There is exactly one platform administrator, and public sign-up is disabled. Class representatives are created only through application review.
      </p>
    </section>
  );
}
