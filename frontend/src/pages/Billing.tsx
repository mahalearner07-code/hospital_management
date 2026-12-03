import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Banknote,
  CreditCard,
  FileText,
  IndianRupee,
  Plus,
  Printer,
  Receipt,
  Search,
  Smartphone,
  Trash2,
  Wallet,
} from "lucide-react";
import { api, ApiError, buildQuery } from "../lib/api";
import { formatDate, formatDateTime, humanize, inr, todayISO } from "../lib/format";
import { downloadReceiptPdf, printReceipt } from "../lib/print";
import { btnGhost, btnPrimary, btnSecondary, btnSm, inputClass, selectClass, tableHead, textareaClass } from "../lib/styles";
import { EmptyState, Field, LoadingBlock, Modal, PageHeader, Pagination, StatCard, StatusBadge } from "../components/ui";
import { PatientPicker } from "../components/PatientPicker";
import { useToast } from "../components/Toast";
import type { Bill, BillList, BillSummary, ClinicSettings, Doctor, Patient, Payment, ServiceItem } from "../types";

const METHODS = [
  { id: "cash", label: "Cash", icon: <Banknote className="h-4 w-4" /> },
  { id: "upi", label: "UPI", icon: <Smartphone className="h-4 w-4" /> },
  { id: "card", label: "Card", icon: <CreditCard className="h-4 w-4" /> },
];

export default function Billing() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const [date, setDate] = useState(todayISO());
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);

  const [data, setData] = useState<BillList | null>(null);
  const [summary, setSummary] = useState<BillSummary | null>(null);
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [viewing, setViewing] = useState<Bill | null>(null);

  const query = useMemo(() => buildQuery({ date, status: status || undefined, search: search.trim() || undefined, page, page_size: pageSize }), [date, status, search, page, pageSize]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, daily] = await Promise.all([
        api.get<BillList>(`/api/bills${query}`),
        api.get<BillSummary>(`/api/bills/summary${buildQuery({ date })}`),
      ]);
      setData(list);
      setSummary(daily);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load billing records.");
    } finally {
      setLoading(false);
    }
  }, [query, date]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.get<ClinicSettings>("/api/settings").then(setSettings).catch(() => undefined);
    api.get<Doctor[]>("/api/doctors").then((list) => setDoctors(list.filter((doctor) => doctor.is_active))).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (params.get("new") === "1") setCreateOpen(true);
  }, [params]);

  const closeCreate = () => {
    setCreateOpen(false);
    if (params.get("new")) {
      params.delete("new");
      setParams(params, { replace: true });
    }
  };

  const recordPayment = async (bill: Bill, amount: number, method: string, reference: string) => {
    const updated = await api.post<Bill>(`/api/bills/${bill.id}/payments`, { amount, method, reference: reference || null });
    toast.success(`Payment of ${inr(amount)} recorded for ${bill.bill_number}.`);
    setPaying(null);
    setViewing(updated);
    await load();
  };

  return (
    <div>
      <PageHeader
        title="Billing & payments"
        subtitle="Raise bills, collect payments and print receipts in Indian Rupees."
        actions={
          <button type="button" className={btnPrimary} onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New bill
          </button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Bills today" value={summary?.bills_count ?? 0} icon={<Receipt className="h-5 w-5" />} hint={`${summary?.paid_bills ?? 0} fully paid`} tone="primary" />
        <StatCard label="Billed" value={inr(summary?.billed_amount ?? 0)} icon={<IndianRupee className="h-5 w-5" />} hint="Total raised today" tone="indigo" />
        <StatCard label="Collected" value={inr(summary?.collected_amount ?? 0)} icon={<Wallet className="h-5 w-5" />} hint="Cash + UPI + card" tone="emerald" />
        <StatCard label="Outstanding" value={inr(summary?.pending_amount ?? 0)} icon={<AlertCircle className="h-5 w-5" />} hint="Pending collection" tone="amber" />
      </div>

      {summary ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-primary-100 bg-primary-50/60 px-4 py-2.5 text-[11px] font-medium text-primary-800">
          <span className="font-bold uppercase tracking-wide">Today by method</span>
          {Object.entries(summary.by_method).map(([method, amount]) => (
            <span key={method} className="rounded-lg bg-white px-2 py-1 ring-1 ring-primary-100">
              {humanize(method)} · {inr(amount)}
            </span>
          ))}
        </div>
      ) : null}

      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <span className="label">Bill date</span>
          <input className={inputClass} type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1); }} aria-label="Bill date" />
        </div>
        <div>
          <span className="label">Payment status</span>
          <select className={selectClass} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Payment status filter">
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <span className="label">Search</span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className={`${inputClass} pl-9`} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Bill number, patient name, mobile or patient ID" aria-label="Search bills" />
          </div>
        </div>
      </div>

      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : null}

      {loading ? (
        <div className="card">
          <LoadingBlock label="Loading bills…" />
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Receipt className="h-6 w-6" />}
            title="No bills for these filters"
            description="Create a bill after a consultation to collect payment and print a receipt."
            action={
              <button type="button" className={btnPrimary} onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> New bill
              </button>
            }
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className={tableHead}>
                <tr>
                  {["Bill", "Patient", "Doctor", "Total", "Paid", "Balance", "Status", ""].map((column, index) => (
                    <th key={`${column}-${index}`} className="whitespace-nowrap px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((bill) => (
                  <tr key={bill.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3">
                      <button type="button" className="text-left" onClick={() => setViewing(bill)}>
                        <span className="block font-semibold text-primary-700 hover:underline">{bill.bill_number}</span>
                        <span className="block text-[11px] text-slate-500">{formatDateTime(bill.created_at)}</span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="block font-medium text-navy">{bill.patient_name ?? "—"}</span>
                      <span className="block text-[11px] text-slate-500">{bill.patient_code ?? ""} {bill.patient_mobile ?? ""}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{bill.doctor_name ?? "—"}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-navy">{inr(bill.total_amount)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-emerald-700">{inr(bill.paid_amount)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{inr(bill.balance)}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge status={bill.payment_status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => setViewing(bill)}>
                          <FileText className="h-3.5 w-3.5" /> View
                        </button>
                        {bill.balance > 0 ? (
                          <button type="button" className={`${btnPrimary} ${btnSm}`} onClick={() => setPaying(bill)}>
                            <IndianRupee className="h-3.5 w-3.5" /> Pay
                          </button>
                        ) : (
                          <button type="button" className={`${btnSecondary} ${btnSm}`} onClick={() => printReceipt(bill, settings)}>
                            <Printer className="h-3.5 w-3.5" /> Print
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3">
            <p className="text-[11px] text-slate-500">
              Showing {data.items.length} of {data.total} bill(s)
            </p>
            <Pagination page={data.page} pageSize={data.page_size} total={data.total} onPage={setPage} />
          </div>
        </div>
      )}

      <NewBillModal
        open={createOpen}
        doctors={doctors}
        settings={settings}
        presetPatientId={params.get("patient")}
        onClose={closeCreate}
        onCreated={async (bill) => {
          closeCreate();
          toast.success(`Bill ${bill.bill_number} created for ${inr(bill.total_amount)}.`);
          setPaying(bill);
          await load();
        }}
      />

      <PaymentModal bill={paying} onClose={() => setPaying(null)} onSubmit={recordPayment} />

      <BillDetailModal
        bill={viewing}
        settings={settings}
        onClose={() => setViewing(null)}
        onPay={(bill) => {
          setViewing(null);
          setPaying(bill);
        }}
      />
    </div>
  );
}

function NewBillModal({
  open,
  doctors,
  settings,
  presetPatientId,
  onClose,
  onCreated,
}: {
  open: boolean;
  doctors: Doctor[];
  settings: ClinicSettings | null;
  presetPatientId: string | null;
  onClose: () => void;
  onCreated: (bill: Bill) => Promise<void> | void;
}) {
  const toast = useToast();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [doctorId, setDoctorId] = useState("");
  const [consultation, setConsultation] = useState("500");
  const [items, setItems] = useState<ServiceItem[]>([]);
  const [discount, setDiscount] = useState("0");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPatient(null);
    setDoctorId("");
    setConsultation(String(settings?.consultation_fee_default ?? 500));
    setItems([]);
    setDiscount("0");
    setNotes("");
    setError(null);
  }, [open, settings]);

  useEffect(() => {
    if (!open || !presetPatientId || patient) return;
    api
      .get<Patient>(`/api/patients/${presetPatientId}`)
      .then((found) => {
        setPatient(found);
        if (found.consultation_fee) setConsultation(String(found.consultation_fee));
      })
      .catch(() => undefined);
  }, [open, presetPatientId, patient]);

  const serviceTotal = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const gross = Number(consultation || 0) + serviceTotal;
  const total = Math.max(0, gross - Number(discount || 0));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!patient) return setError("Select the patient being billed.");
    if (total < 0) return setError("Discount cannot exceed the bill amount.");
    setSaving(true);
    try {
      const bill = await api.post<Bill>("/api/bills", {
        patient_id: patient.id,
        doctor_id: doctorId ? Number(doctorId) : null,
        consultation_charge: Number(consultation || 0),
        service_items: items.filter((item) => item.name.trim() && Number(item.amount) > 0),
        discount: Number(discount || 0),
        notes: notes.trim() || null,
      });
      await onCreated(bill);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not create the bill.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Create bill" description="Consultation and service charges are totalled automatically." onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}

        <Field label="Patient *">
          <PatientPicker value={patient} onChange={setPatient} />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Consulting doctor">
            <select className={selectClass} value={doctorId} onChange={(event) => {
              setDoctorId(event.target.value);
              const doctor = doctors.find((item) => String(item.id) === event.target.value);
              if (doctor && Number(consultation) === Number(settings?.consultation_fee_default ?? 500)) {
                setConsultation(String(doctor.consultation_fee));
              }
            }}>
              <option value="">Not specified</option>
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.full_name} — {inr(doctor.consultation_fee)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Consultation charge (₹)">
            <input className={inputClass} type="number" min={0} value={consultation} onChange={(event) => setConsultation(event.target.value)} />
          </Field>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="label mb-0">Additional services</span>
            <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => setItems([...items, { name: "", amount: 0 }])}>
              <Plus className="h-3.5 w-3.5" /> Add service
            </button>
          </div>
          {items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 px-3 py-3 text-[11px] text-slate-500">
              No extra services. Add items such as dressing, injection, lab test or ECG.
            </p>
          ) : (
            <div className="space-y-2">
              {items.map((item, index) => (
                <div key={index} className="flex gap-2">
                  <input
                    className={inputClass}
                    value={item.name}
                    placeholder="Service name"
                    onChange={(event) => setItems(items.map((row, rowIndex) => (rowIndex === index ? { ...row, name: event.target.value } : row)))}
                  />
                  <input
                    className={`${inputClass} w-32`}
                    type="number"
                    min={0}
                    value={item.amount || ""}
                    placeholder="Amount"
                    onChange={(event) => setItems(items.map((row, rowIndex) => (rowIndex === index ? { ...row, amount: Number(event.target.value) } : row)))}
                  />
                  <button type="button" className={`${btnGhost} shrink-0`} onClick={() => setItems(items.filter((_, rowIndex) => rowIndex !== index))} aria-label="Remove service">
                    <Trash2 className="h-4 w-4 text-rose-500" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Discount (₹)">
            <input className={inputClass} type="number" min={0} value={discount} onChange={(event) => setDiscount(event.target.value)} />
          </Field>
          <Field label="Notes">
            <input className={inputClass} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional remark on the bill" />
          </Field>
        </div>

        <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <div className="flex items-center justify-between text-slate-600">
            <span>Consultation</span>
            <span>{inr(Number(consultation || 0))}</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-slate-600">
            <span>Services</span>
            <span>{inr(serviceTotal)}</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-slate-600">
            <span>Discount</span>
            <span>-{inr(Number(discount || 0))}</span>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-base font-bold text-navy">
            <span>Total payable</span>
            <span>{inr(total)}</span>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={saving}>
            <Receipt className="h-4 w-4" /> Create bill
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PaymentModal({
  bill,
  onClose,
  onSubmit,
}: {
  bill: Bill | null;
  onClose: () => void;
  onSubmit: (bill: Bill, amount: number, method: string, reference: string) => Promise<void>;
}) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (bill) {
      setAmount(String(bill.balance));
      setMethod("cash");
      setReference("");
      setError(null);
    }
  }, [bill]);

  if (!bill) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return setError("Enter a payment amount greater than zero.");
    if (value > bill.balance + 0.01) return setError(`Payment cannot exceed the balance of ${inr(bill.balance)}.`);
    setSaving(true);
    setError(null);
    try {
      await onSubmit(bill, value, method, reference.trim());
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not record the payment.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Record payment · ${bill.bill_number}`} description={`${bill.patient_name ?? "Patient"} · balance ${inr(bill.balance)}`}>
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}
        <Field label="Amount (₹) *">
          <input className={inputClass} type="number" min={0} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        </Field>
        <div>
          <span className="label">Payment method *</span>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setMethod(option.id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  method === option.id ? "border-primary bg-primary-50 text-primary-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {option.icon}
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <Field label={method === "cash" ? "Received by (optional)" : "Transaction reference"}>
          <input className={inputClass} value={reference} onChange={(event) => setReference(event.target.value)} placeholder={method === "cash" ? "Reception desk" : "UPI / card reference"} />
        </Field>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={saving}>
            <Wallet className="h-4 w-4" /> Record {inr(Number(amount || 0))}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function BillDetailModal({
  bill,
  settings,
  onClose,
  onPay,
}: {
  bill: Bill | null;
  settings: ClinicSettings | null;
  onClose: () => void;
  onPay: (bill: Bill) => void;
}) {
  if (!bill) return null;
  return (
    <Modal
      open
      onClose={onClose}
      title={bill.bill_number}
      description={`${bill.patient_name ?? "Patient"} · ${formatDate(bill.created_at)}`}
      size="lg"
      footer={
        <>
          <button type="button" className={btnGhost} onClick={onClose}>
            Close
          </button>
          <button type="button" className={btnSecondary} onClick={() => printReceipt(bill, settings)}>
            <Printer className="h-4 w-4" /> Print receipt
          </button>
          <button type="button" className={btnSecondary} onClick={() => downloadReceiptPdf(bill, settings)}>
            <FileText className="h-4 w-4" /> Download PDF
          </button>
          {bill.balance > 0 ? (
            <button type="button" className={btnPrimary} onClick={() => onPay(bill)}>
              <IndianRupee className="h-4 w-4" /> Record payment
            </button>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Patient</p>
            <p className="text-sm font-semibold text-navy">
              {bill.patient_name} <span className="text-xs font-normal text-slate-500">{bill.patient_code}</span>
            </p>
            <p className="text-[11px] text-slate-500">{bill.patient_mobile}</p>
          </div>
          <StatusBadge status={bill.payment_status} />
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200">
          <table className="min-w-full text-sm">
            <thead className={tableHead}>
              <tr>
                <th className="px-4 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Description</th>
                <th className="px-4 py-2 text-right text-[11px] font-bold uppercase tracking-wide text-slate-500">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-4 py-2 text-slate-700">Consultation {bill.doctor_name ? `· ${bill.doctor_name}` : ""}</td>
                <td className="px-4 py-2 text-right text-slate-700">{inr(bill.consultation_charge)}</td>
              </tr>
              {bill.service_items.map((item, index) => (
                <tr key={index}>
                  <td className="px-4 py-2 text-slate-700">{item.name}</td>
                  <td className="px-4 py-2 text-right text-slate-700">{inr(item.amount)}</td>
                </tr>
              ))}
              {bill.discount > 0 ? (
                <tr>
                  <td className="px-4 py-2 text-slate-700">Discount</td>
                  <td className="px-4 py-2 text-right text-emerald-700">-{inr(bill.discount)}</td>
                </tr>
              ) : null}
              <tr className="bg-slate-50">
                <td className="px-4 py-2.5 font-bold text-navy">Total</td>
                <td className="px-4 py-2.5 text-right font-bold text-navy">{inr(bill.total_amount)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Payments</p>
            {bill.payments.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500">No payment recorded yet.</p>
            ) : (
              <ul className="mt-1 space-y-1.5">
                {bill.payments.map((payment: Payment) => (
                  <li key={payment.id} className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      {humanize(payment.method)} · {formatDateTime(payment.paid_at)}
                    </span>
                    <span className="font-semibold text-navy">{inr(payment.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Summary</p>
            <div className="mt-1 space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Paid</span>
                <span className="font-semibold text-emerald-700">{inr(bill.paid_amount)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Balance</span>
                <span className="font-semibold text-navy">{inr(bill.balance)}</span>
              </div>
              {bill.notes ? <p className="pt-1 text-[11px] text-slate-500">{bill.notes}</p> : null}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
