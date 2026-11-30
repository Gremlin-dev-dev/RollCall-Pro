import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, Pill } from "@/components/rollcall/records-ui";
import { useOverrideAttendance, useSessionRecords, type AttendanceStatus } from "@/lib/cr-actions";
import { useClassStudents, type SessionRow } from "@/lib/cr-data";

const OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: "present", label: "Present" },
  { value: "present_late", label: "Present (late)" },
  { value: "rejected", label: "Rejected" },
  { value: "absent", label: "Absent" },
];

type Target = { studentId: string; name: string; status: AttendanceStatus | null };

export function SessionAttendanceDialog({ session, onClose }: { session: SessionRow; onClose: () => void }) {
  const students = useClassStudents();
  const records = useSessionRecords(session.id);
  const [target, setTarget] = useState<Target | null>(null);

  const byStudent = new Map((records.data ?? []).map((record) => [record.student_id, record]));
  const verified = (students.data ?? []).filter((student) => student.status === "verified");
  const error = students.error ?? records.error;
  const loading = students.isLoading || records.isLoading;

  return (
    <>
      <Dialog title={session.title} eyebrow="SESSION ATTENDANCE" onClose={onClose}>
        <p className="rc-muted-copy">Change a student's attendance if their phone failed or the record is wrong. A reason is required and is logged.</p>
        {error ? (
          <p className="rc-form-notice" role="alert">
            Attendance could not be loaded. {error.message}
          </p>
        ) : loading ? (
          <p className="rc-muted-copy">Loading attendance…</p>
        ) : verified.length === 0 ? (
          <p className="rc-muted-copy">No verified students in your class yet.</p>
        ) : (
          <div className="rc-table-scroll">
            <table className="rc-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Matric number</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {verified.map((student) => {
                  const record = byStudent.get(student.student_id);
                  return (
                    <tr key={student.student_id}>
                      <td>{student.full_name}</td>
                      <td>{student.matric_number ?? "—"}</td>
                      <td>
                        {record ? <Pill status={record.status} /> : <span className="rc-cell-muted">Not submitted</span>}
                        {record?.override_reason && <div className="rc-cell-muted">Changed: {record.override_reason}</div>}
                      </td>
                      <td>
                        <Button
                          type="button"
                          variant="outline"
                          className="rc-button rc-button-outline rc-row-button"
                          onClick={() => setTarget({ studentId: student.student_id, name: student.full_name, status: record?.status ?? null })}
                        >
                          Change
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="rc-dialog-actions">
          <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </Dialog>
      {target && <OverrideDialog session={session} target={target} onClose={() => setTarget(null)} />}
    </>
  );
}

function OverrideDialog({ session, target, onClose }: { session: SessionRow; target: Target; onClose: () => void }) {
  const override = useOverrideAttendance();
  const [message, setMessage] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const status = String(data.get("status") ?? "") as AttendanceStatus;
    const reason = String(data.get("reason") ?? "").trim();
    if (reason.length < 3) {
      setMessage("Enter a reason for the change.");
      return;
    }
    setMessage("");
    override.mutate(
      { sessionId: session.id, studentId: target.studentId, status, reason },
      { onSuccess: onClose, onError: (error) => setMessage(error.message) },
    );
  }

  return (
    <Dialog title={`Change attendance: ${target.name}`} eyebrow="MANUAL CHANGE" onClose={onClose}>
      <form className="rc-dialog-form" onSubmit={submit}>
        <label className="rc-field" htmlFor="override-status">
          <span className="rc-label">NEW STATUS</span>
          <select id="override-status" name="status" className="rc-select" defaultValue={target.status && target.status !== "late_pending" ? target.status : "present"}>
            {OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="rc-field" htmlFor="override-reason">
          <span className="rc-label">REASON (REQUIRED)</span>
          <textarea id="override-reason" name="reason" className="rc-textarea" rows={3} maxLength={300} required />
        </label>
        {message && (
          <p className="rc-form-notice" role="alert">
            {message}
          </p>
        )}
        <div className="rc-dialog-actions">
          <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="rc-button rc-button-primary" disabled={override.isPending}>
            {override.isPending ? "Saving…" : "Save change"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
