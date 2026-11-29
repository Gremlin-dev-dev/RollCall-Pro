import { useMemo, useState } from "react";
import { FileSpreadsheet, FileText, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/rollcall/empty-state";
import { Pill } from "@/components/rollcall/records-ui";
import { useMyClass, useReportRecords, type ReportRecord } from "@/lib/cr-data";
import { formatDateTime, humanize } from "@/lib/format";
import { downloadCsv, downloadExcel, downloadPdf, printReport, type ReportLine } from "@/lib/report-export";

const STATUSES: ReportRecord["status"][] = ["present", "late_pending", "present_late", "rejected", "absent"];
const STATUS_LABELS: Record<ReportRecord["status"], string> = {
  present: "Present",
  late_pending: "Late (pending)",
  present_late: "Present (late)",
  rejected: "Rejected",
  absent: "Absent",
};
const PAGE_SIZE = 100;

function toLine(record: ReportRecord): ReportLine {
  return {
    student: record.student_name,
    matric: record.matric_number ?? "",
    course: `${record.course_code} ${record.course_title}`.trim(),
    semester: record.semester,
    session: record.session_title,
    date: record.session_date ?? "",
    status: STATUS_LABELS[record.status],
    submitted: record.submitted_at ? new Date(record.submitted_at).toLocaleString() : "",
  };
}

export function ReportsScreen() {
  const records = useReportRecords();
  const cls = useMyClass();
  const [course, setCourse] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [semester, setSemester] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const all = useMemo(() => records.data ?? [], [records.data]);

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of all) if (r.course_id) map.set(r.course_id, `${r.course_code} · ${r.course_title}`);
    return [...map.entries()];
  }, [all]);
  const semesterOptions = useMemo(() => [...new Set(all.map((r) => r.semester).filter(Boolean))], [all]);
  const sessionOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of all) if (r.session_id && (!course || r.course_id === course)) map.set(r.session_id, `${r.session_title} (${r.session_date ?? "no date"})`);
    return [...map.entries()];
  }, [all, course]);

  const filtered = useMemo(
    () =>
      all
        .filter(
          (r) =>
            (!course || r.course_id === course) &&
            (!sessionId || r.session_id === sessionId) &&
            (!semester || r.semester === semester) &&
            (!status || r.status === status) &&
            (!from || (r.session_date ?? "") >= from) &&
            (!to || (r.session_date ?? "") <= to),
        )
        .sort((a, b) => (b.session_date ?? "").localeCompare(a.session_date ?? "") || a.student_name.localeCompare(b.student_name)),
    [all, course, sessionId, semester, status, from, to],
  );

  const counts = STATUSES.map((s) => [s, filtered.filter((r) => r.status === s).length] as const);
  const lines = () => filtered.map(toLine);
  const title = `Attendance report${cls.data ? ` · ${cls.data.name}` : ""}`;

  async function run(task: () => Promise<void> | void) {
    setMessage("");
    setBusy(true);
    try {
      await task();
    } catch {
      setMessage("The export failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function print() {
    if (!printReport(lines(), title)) setMessage("Your browser blocked the print window. Allow pop-ups for this site and try again.");
  }

  const disabled = filtered.length === 0 || busy;

  return (
    <div className="rc-section-block rc-report-block">
      <p className="rc-eyebrow">REPORT FILTERS</p>
      <div className="rc-filter-grid">
        <label className="rc-field">
          <span className="rc-label">ACADEMIC SESSION</span>
          <select className="rc-select" defaultValue="" disabled={!cls.data}>
            <option value="">{cls.data ? cls.data.academic_session : "All sessions"}</option>
          </select>
        </label>
        <label className="rc-field">
          <span className="rc-label">SEMESTER</span>
          <select className="rc-select" value={semester} onChange={(e) => { setSemester(e.target.value); setVisible(PAGE_SIZE); }}>
            <option value="">All semesters</option>
            {semesterOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="rc-field">
          <span className="rc-label">COURSE</span>
          <select className="rc-select" value={course} onChange={(e) => { setCourse(e.target.value); setSessionId(""); setVisible(PAGE_SIZE); }}>
            <option value="">All courses</option>
            {courseOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="rc-field">
          <span className="rc-label">ATTENDANCE SESSION</span>
          <select className="rc-select" value={sessionId} onChange={(e) => { setSessionId(e.target.value); setVisible(PAGE_SIZE); }}>
            <option value="">All sessions</option>
            {sessionOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="rc-field">
          <span className="rc-label">ATTENDANCE STATUS</span>
          <select className="rc-select" value={status} onChange={(e) => { setStatus(e.target.value); setVisible(PAGE_SIZE); }}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
        </label>
      </div>
      <div className="rc-report-range">
        <label className="rc-field"><span className="rc-label">FROM</span><Input className="rc-input" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setVisible(PAGE_SIZE); }} /></label>
        <label className="rc-field"><span className="rc-label">TO</span><Input className="rc-input" type="date" value={to} onChange={(e) => { setTo(e.target.value); setVisible(PAGE_SIZE); }} /></label>
      </div>
      <div className="rc-export-row">
        <span className="rc-muted-copy">{records.isLoading ? "Loading records…" : `${filtered.length} of ${all.length} records match`}</span>
        <div>
          <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={disabled} onClick={() => void run(() => downloadExcel(lines()))}><FileSpreadsheet aria-hidden="true" /> Excel</Button>
          <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={disabled} onClick={() => void run(() => downloadCsv(lines()))}><FileText aria-hidden="true" /> CSV</Button>
          <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={disabled} onClick={() => void run(() => downloadPdf(lines(), title))}><FileText aria-hidden="true" /> PDF</Button>
          <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={disabled} onClick={print}><Printer aria-hidden="true" /> Print</Button>
        </div>
      </div>
      {message && <p className="rc-form-notice" role="alert">{message}</p>}
      {records.error && <p className="rc-form-notice" role="alert">Records could not be loaded. {records.error.message}</p>}

      {!records.isLoading && !records.error && (
        filtered.length === 0 ? (
          <EmptyState icon={FileSpreadsheet} title={all.length === 0 ? "No report data yet" : "No records match your filters"} description={all.length === 0 ? "Records appear here after students submit attendance or a session is closed." : "Try widening the filters."} />
        ) : (
          <>
            <div className="rc-report-summary">
              {counts.map(([s, n]) => <span key={s} className="rc-pill">{humanize(STATUS_LABELS[s])}: {n}</span>)}
            </div>
            <div className="rc-table-scroll">
              <table className="rc-table">
                <thead><tr>{["Student", "Matric number", "Course", "Session", "Date", "Status", "Submitted"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {filtered.slice(0, visible).map((r) => (
                    <tr key={r.id}>
                      <td>{r.student_name}</td>
                      <td>{r.matric_number ?? "—"}</td>
                      <td>{r.course_code}</td>
                      <td>{r.session_title}</td>
                      <td>{r.session_date ?? "—"}</td>
                      <td><Pill status={r.status} /></td>
                      <td>{formatDateTime(r.submitted_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtered.length > visible && (
              <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                Show more ({filtered.length - visible} remaining)
              </Button>
            )}
          </>
        )
      )}
    </div>
  );
}
