export type ReportLine = {
  student: string;
  matric: string;
  course: string;
  semester: string;
  session: string;
  date: string;
  status: string;
  submitted: string;
};

export const REPORT_HEADERS = ["Student", "Matric number", "Course", "Semester", "Session", "Date", "Status", "Submitted"];

export function lineToCells(line: ReportLine): string[] {
  return [line.student, line.matric, line.course, line.semester, line.session, line.date, line.status, line.submitted];
}

/** Quotes a CSV cell and neutralises spreadsheet formulas (=, +, -, @) so exports are safe to open. */
export function csvCell(value: string): string {
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: string[][]): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function reportFileName(extension: string): string {
  return `attendance-report-${new Date().toISOString().slice(0, 10)}.${extension}`;
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(lines: ReportLine[]): void {
  const csv = toCsv(REPORT_HEADERS, lines.map(lineToCells));
  download(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), reportFileName("csv"));
}

export async function downloadExcel(lines: ReportLine[]): Promise<void> {
  const mod = await import("exceljs");
  const ExcelJS = mod.default ?? mod;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Attendance");
  sheet.addRow(REPORT_HEADERS).font = { bold: true };
  for (const line of lines) sheet.addRow(lineToCells(line)); // values are written as text, never as formulas
  sheet.columns.forEach((column) => {
    column.width = 22;
  });
  const buffer = await workbook.xlsx.writeBuffer();
  download(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), reportFileName("xlsx"));
}

export async function downloadPdf(lines: ReportLine[], title: string): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(14);
  doc.text(title, 14, 14);
  doc.setFontSize(9);
  doc.text(`Generated ${new Date().toLocaleString()} · ${lines.length} records`, 14, 20);
  autoTable(doc, { head: [REPORT_HEADERS], body: lines.map(lineToCells), startY: 25, styles: { fontSize: 8 }, headStyles: { fillColor: [30, 30, 30] } });
  doc.save(reportFileName("pdf"));
}

export function printReport(lines: ReportLine[], title: string): boolean {
  const popup = window.open("", "_blank");
  if (!popup) return false;
  const head = REPORT_HEADERS.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  const body = lines.map((line) => `<tr>${lineToCells(line).map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("");
  popup.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
      body{font:12px system-ui,sans-serif;margin:24px;color:#111}h1{font-size:16px;margin:0 0 4px}p{margin:0 0 14px;color:#555}
      table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:5px 7px;text-align:left}th{background:#eee}
    </style></head><body><h1>${escapeHtml(title)}</h1><p>Generated ${escapeHtml(new Date().toLocaleString())} · ${lines.length} records</p>
    <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`,
  );
  popup.document.close();
  popup.focus();
  popup.print();
  return true;
}
