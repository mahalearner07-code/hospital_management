import { jsPDF } from "jspdf";
import type { Bill, ClinicSettings, Patient, QueueEntry } from "../types";
import { formatDate, formatDateTime, formatTime, inr } from "./format";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

const DOC_STYLE = `
  *{box-sizing:border-box}
  body{font-family:"Segoe UI",Roboto,Arial,sans-serif;color:#102C50;margin:0;padding:24px;background:#fff}
  .slip{max-width:440px;margin:0 auto;border:1px solid #cfe0f5;border-radius:14px;padding:22px}
  .brand{display:flex;align-items:center;gap:10px;border-bottom:1px dashed #cfe0f5;padding-bottom:12px;margin-bottom:14px}
  .logo{width:38px;height:38px;border-radius:10px;background:#1768C4;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px}
  h1{font-size:17px;margin:0;letter-spacing:-.2px}
  .muted{color:#64748b;font-size:11px;margin:2px 0 0}
  h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#64748b;margin:0 0 6px}
  .token{font-size:46px;font-weight:800;text-align:center;letter-spacing:-2px;margin:6px 0 2px;color:#1768C4}
  .row{display:flex;justify-content:space-between;gap:12px;font-size:12px;padding:3px 0}
  .row span:first-child{color:#64748b}
  .row span:last-child{font-weight:600;text-align:right}
  table{width:100%;border-collapse:collapse;font-size:12px;margin:8px 0}
  th{text-align:left;color:#64748b;font-size:10px;text-transform:uppercase;letter-spacing:.06em;border-bottom:1px solid #e2e8f0;padding:6px 0}
  td{padding:5px 0;border-bottom:1px solid #f1f5f9}
  td.num{text-align:right;white-space:nowrap}
  .total{display:flex;justify-content:space-between;font-size:15px;font-weight:700;border-top:2px solid #102C50;margin-top:8px;padding-top:8px}
  .badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:700;text-transform:uppercase}
  .paid{background:#ecfdf5;color:#047857}
  .pending{background:#fef2f2;color:#b91c1c}
  .partial{background:#fffbeb;color:#b45309}
  .foot{margin-top:14px;border-top:1px dashed #cfe0f5;padding-top:10px;font-size:10px;color:#94a3b8;text-align:center;line-height:1.5}
  @media print{body{padding:0}.slip{border:none}}
`;

function printDocument(title: string, body: string): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8" /><title>${esc(title)}</title><style>${DOC_STYLE}</style></head><body>${body}</body></html>`
  );
  doc.close();
  window.setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => frame.remove(), 2000);
  }, 250);
}

function brandBlock(settings: ClinicSettings | null): string {
  const name = settings?.clinic_name || "MediDesk Clinic";
  const logo = (settings?.logo_text || name.slice(0, 2)).toUpperCase().slice(0, 3);
  const contact = [settings?.phone, settings?.email].filter(Boolean).map(esc).join(" · ");
  return `<div class="brand"><div class="logo">${esc(logo)}</div><div>
    <h1>${esc(name)}</h1>
    <p class="muted">${esc(settings?.tagline || "Smart Clinic Reception Management")}</p>
    ${contact ? `<p class="muted">${contact}</p>` : ""}
    ${settings?.address ? `<p class="muted">${esc(settings.address)}</p>` : ""}
  </div></div>`;
}

export function printRegistrationSlip(patient: Patient, settings: ClinicSettings | null): void {
  const rows = [
    ["Patient ID", patient.patient_code],
    ["Full name", patient.full_name],
    ["Age / Gender", `${patient.age} yrs · ${patient.gender}`],
    ["Mobile", patient.mobile],
    ["Email", patient.email || "—"],
    ["Blood group", patient.blood_group || "—"],
    ["Emergency contact", patient.emergency_contact || "—"],
    ["Address", patient.address || "—"],
    ["Registered on", formatDate(patient.created_at)],
  ];
  const body = `<div class="slip">${brandBlock(settings)}
    <h2>Patient registration</h2>
    ${rows.map(([label, value]) => `<div class="row"><span>${esc(label)}</span><span>${esc(value)}</span></div>`).join("")}
    <div class="foot">Please carry this slip for all future visits.<br />Generated on ${esc(formatDateTime(new Date().toISOString()))}</div>
  </div>`;
  printDocument(`Registration ${patient.patient_code}`, body);
}

export function printTokenSlip(entry: QueueEntry, settings: ClinicSettings | null): void {
  const body = `<div class="slip">${brandBlock(settings)}
    <h2>Token slip · ${esc(formatDate(entry.queue_date))}</h2>
    <div class="token">#${esc(entry.token_no)}</div>
    <p class="muted" style="text-align:center">${esc(entry.patient_name || "Patient")} · ${esc(entry.patient_code || "")}</p>
    <div class="row"><span>Doctor</span><span>${esc(entry.doctor_name || "Any available")}</span></div>
    <div class="row"><span>Priority</span><span>${esc(entry.priority === "emergency" ? "Emergency" : "Normal")}</span></div>
    <div class="row"><span>Issued at</span><span>${esc(formatTime(entry.created_at.slice(11, 16)))}</span></div>
    <div class="row"><span>Status</span><span>${esc(entry.status)}</span></div>
    <div class="foot">Please wait in the reception area until your token is called.<br />Generated on ${esc(formatDateTime(new Date().toISOString()))}</div>
  </div>`;
  printDocument(`Token ${entry.token_no}`, body);
}

function receiptBody(bill: Bill, settings: ClinicSettings | null): string {
  const services = bill.service_items?.length
    ? bill.service_items
    : [{ name: "Consultation", amount: bill.consultation_charge }];
  const rows = services
    .map(
      (item) =>
        `<tr><td>${esc(item.name)}</td><td class="num">${esc(inr(item.amount, true))}</td></tr>`
    )
    .join("");
  const payments = (bill.payments || [])
    .map(
      (payment) =>
        `<div class="row"><span>${esc(payment.method.toUpperCase())}${payment.reference ? ` · ${esc(payment.reference)}` : ""}</span><span>${esc(
          inr(payment.amount, true)
        )} · ${esc(formatDateTime(payment.paid_at))}</span></div>`
    )
    .join("");
  return `${brandBlock(settings)}
    <h2>Receipt ${esc(bill.bill_number)}</h2>
    <div class="row"><span>Patient</span><span>${esc(bill.patient_name || "—")} (${esc(bill.patient_code || "—")})</span></div>
    <div class="row"><span>Doctor</span><span>${esc(bill.doctor_name || "—")}</span></div>
    <div class="row"><span>Date</span><span>${esc(formatDateTime(bill.created_at))}</span></div>
    <table><thead><tr><th>Description</th><th class="num">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="row"><span>Consultation</span><span>${esc(inr(bill.consultation_charge, true))}</span></div>
    <div class="row"><span>Services</span><span>${esc(inr(bill.service_charge, true))}</span></div>
    <div class="row"><span>Discount</span><span>− ${esc(inr(bill.discount, true))}</span></div>
    <div class="total"><span>Total</span><span>${esc(inr(bill.total_amount, true))}</span></div>
    <div class="row"><span>Paid</span><span>${esc(inr(bill.paid_amount, true))}</span></div>
    <div class="row"><span>Balance</span><span>${esc(inr(bill.balance, true))}</span></div>
    <div class="row"><span>Status</span><span><span class="badge ${esc(bill.payment_status)}">${esc(bill.payment_status)}</span></span></div>
    ${payments ? `<h2 style="margin-top:14px">Payments</h2>${payments}` : ""}
    <div class="foot">${esc(settings?.gstin ? `GSTIN: ${settings.gstin}` : "")}<br />This is a computer generated receipt. Thank you for visiting.</div>`;
}

export function printReceipt(bill: Bill, settings: ClinicSettings | null): void {
  printDocument(`Receipt ${bill.bill_number}`, `<div class="slip">${receiptBody(bill, settings)}</div>`);
}

export function downloadReceiptPdf(bill: Bill, settings: ClinicSettings | null): void {
  const doc = new jsPDF({ unit: "pt", format: "a5" });
  const left = 36;
  const right = 384;
  let y = 44;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(settings?.clinic_name || "MediDesk Clinic", left, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100);
  const contact = [settings?.phone, settings?.email].filter(Boolean).join(" | ");
  if (contact) {
    doc.text(contact, left, y);
    y += 11;
  }
  if (settings?.address) {
    doc.text(settings.address, left, y, { maxWidth: right - left });
    y += 11;
  }
  doc.setTextColor(16, 44, 80);
  doc.setDrawColor(200, 215, 235);
  doc.line(left, y, right, y);
  y += 18;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`Receipt ${bill.bill_number}`, left, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(formatDateTime(bill.created_at), right, y, { align: "right" });
  y += 16;

  const meta: [string, string][] = [
    ["Patient", `${bill.patient_name || "-"} (${bill.patient_code || "-"})`],
    ["Doctor", bill.doctor_name || "-"],
    ["Status", bill.payment_status.toUpperCase()],
  ];
  meta.forEach(([label, value]) => {
    doc.setTextColor(110);
    doc.text(label, left, y);
    doc.setTextColor(16, 44, 80);
    doc.text(value, left + 70, y);
    y += 13;
  });

  y += 6;
  doc.setDrawColor(220, 230, 242);
  doc.line(left, y, right, y);
  y += 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("DESCRIPTION", left, y);
  doc.text("AMOUNT", right, y, { align: "right" });
  y += 12;
  doc.setFont("helvetica", "normal");

  const services = bill.service_items?.length ? bill.service_items : [{ name: "Consultation", amount: bill.consultation_charge }];
  services.forEach((item) => {
    doc.text(String(item.name).slice(0, 46), left, y);
    doc.text(inr(item.amount, true), right, y, { align: "right" });
    y += 12;
  });

  y += 4;
  doc.line(left, y, right, y);
  y += 14;
  const lines: [string, string][] = [
    ["Consultation", inr(bill.consultation_charge, true)],
    ["Services", inr(bill.service_charge, true)],
    ["Discount", `- ${inr(bill.discount, true)}`],
  ];
  lines.forEach(([label, value]) => {
    doc.text(label, left, y);
    doc.text(value, right, y, { align: "right" });
    y += 12;
  });

  y += 4;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("TOTAL", left, y);
  doc.text(inr(bill.total_amount, true), right, y, { align: "right" });
  y += 16;
  doc.setFontSize(9);
  doc.text("Paid", left, y);
  doc.text(inr(bill.paid_amount, true), right, y, { align: "right" });
  y += 12;
  doc.text("Balance", left, y);
  doc.text(inr(bill.balance, true), right, y, { align: "right" });

  y += 26;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(130);
  doc.text(
    `${settings?.gstin ? `GSTIN: ${settings.gstin} | ` : ""}Computer generated receipt. Thank you for visiting.`,
    left,
    y,
    { maxWidth: right - left }
  );

  doc.save(`${bill.bill_number}.pdf`);
}

export function downloadTablePdf(options: {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number)[][];
  filename: string;
}): void {
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: options.columns.length > 5 ? "landscape" : "portrait" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const left = 36;
  const right = pageWidth - 36;
  let y = 48;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(options.title, left, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(110);
  if (options.subtitle) {
    doc.text(options.subtitle, left, y);
    y += 12;
  }
  doc.text(`Generated ${formatDateTime(new Date().toISOString())}`, left, y);
  y += 16;
  doc.setTextColor(16, 44, 80);

  const columnWidth = (right - left) / options.columns.length;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  options.columns.forEach((column, index) => {
    doc.text(column.toUpperCase().slice(0, 22), left + index * columnWidth, y);
  });
  y += 6;
  doc.setDrawColor(200, 215, 235);
  doc.line(left, y, right, y);
  y += 12;

  doc.setFont("helvetica", "normal");
  options.rows.forEach((row) => {
    if (y > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      y = 48;
    }
    row.forEach((cell, index) => {
      doc.text(String(cell ?? "").slice(0, 26), left + index * columnWidth, y);
    });
    y += 12;
  });

  if (!options.rows.length) {
    doc.text("No records for the selected filters.", left, y);
  }

  doc.save(options.filename);
}
