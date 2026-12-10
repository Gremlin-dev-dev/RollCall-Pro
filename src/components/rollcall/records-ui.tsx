import { useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/rollcall/empty-state";
import { humanize } from "@/lib/format";

/* ---------- shared pieces ---------- */

type Tone = "ok" | "warn" | "bad";
const TONES: Record<string, Tone> = {
  approved: "ok", active: "ok", verified: "ok", open: "ok", present: "ok", present_late: "ok",
  pending: "warn", scheduled: "warn", closed: "warn", archived: "warn", late_pending: "warn",
  rejected: "bad", suspended: "bad", absent: "bad",
};

export function Pill({ status }: { status: string | null }) {
  if (!status) return <span className="rc-cell-muted">—</span>;
  return <span className={`rc-pill rc-pill-${TONES[status] ?? "warn"}`}>{humanize(status)}</span>;
}

export type Row = { key: string; text: string; status?: string; group?: string; cells: ReactNode[] };

export type GroupFilter = { label: string; allLabel: string; options: { value: string; label: string }[] };

export function RecordsBlock({
  columns,
  rows,
  loading,
  error,
  empty,
  statusOptions,
  groupFilter,
}: {
  columns: string[];
  rows: Row[];
  loading: boolean;
  error: Error | null;
  empty: { icon: LucideIcon; title: string; description: string };
  statusOptions?: string[];
  groupFilter?: GroupFilter;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [group, setGroup] = useState("all");
  const query = search.trim().toLowerCase();
  const visible = rows.filter(
    (row) =>
      (status === "all" || row.status === status) &&
      (group === "all" || row.group === group) &&
      (!query || row.text.toLowerCase().includes(query)),
  );
  const filtering = Boolean(query) || status !== "all" || group !== "all";

  return (
    <section className="rc-section-block rc-records-block">
      <div className="rc-record-filters">
        <label className="rc-search-field">
          <span className="rc-sr-only">Search records</span>
          <Input className="rc-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search records" />
        </label>
        {groupFilter && (
          <label className="rc-filter-select">
            <span className="rc-sr-only">{groupFilter.label}</span>
            <select className="rc-select" value={group} onChange={(event) => setGroup(event.target.value)}>
              <option value="all">{groupFilter.allLabel}</option>
              {groupFilter.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {statusOptions && (
          <label className="rc-filter-select">
            <span className="rc-sr-only">Filter by status</span>
            <select className="rc-select" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="all">All statuses</option>
              {statusOptions.map((option) => (
                <option key={option} value={option}>
                  {humanize(option)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="rc-table-scroll">
        <table className="rc-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.key}>
                {row.cells.map((cell, index) => (
                  <td key={index}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error ? (
        <p className="rc-form-notice rc-panel-pad" role="alert">
          These records could not be loaded. {error.message}
        </p>
      ) : loading ? (
        <p className="rc-muted-copy rc-panel-pad">Loading records…</p>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={empty.icon}
          title={filtering ? "No records match your filters" : empty.title}
          description={filtering ? "Try a different search or filter." : empty.description}
        />
      ) : (
        <p className="rc-record-filter-note">
          {visible.length} {visible.length === 1 ? "record" : "records"}
        </p>
      )}
    </section>
  );
}


export function Dialog({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  // Rendered at the very top of the page (document.body), so it always sits above the bottom bar and the header.
  return createPortal(
    <div
      className="rc-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="rc-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="rc-dialog-heading">
          <div>
            <p className="rc-eyebrow">{eyebrow}</p>
            <h2 id={titleId}>{title}</h2>
          </div>
          <Button type="button" variant="ghost" className="rc-icon-button" aria-label="Close dialog" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  );
}

export function FormField({ label, name, type = "text", defaultValue, required = true, min, max, placeholder }: {
  label: string; name: string; type?: string; defaultValue?: string; required?: boolean; min?: number; max?: number; placeholder?: string;
}) {
  return (
    <label className="rc-field" htmlFor={`field-${name}`}>
      <span className="rc-label">{label}</span>
      <Input id={`field-${name}`} className="rc-input" name={name} type={type} required={required} {...(defaultValue !== undefined ? { defaultValue } : {})} {...(min !== undefined ? { min } : {})} {...(max !== undefined ? { max } : {})} {...(placeholder ? { placeholder } : {})} />
    </label>
  );
}
