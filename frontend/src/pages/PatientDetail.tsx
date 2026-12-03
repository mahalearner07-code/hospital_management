import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarPlus,
  ClipboardList,
  FileText,
  Pencil,
  Phone,
  Printer,
  Receipt,
  Ticket,
  UserRound,
} from "lucide-react";
import { api, ApiError, buildQuery } from "../lib/api";
import { formatDate, formatDateTime, humanize, inr, initials } from "../lib/format";
import { printReceipt, printRegistrationSlip } from "../lib/print";
import { btnGhost, btnPrimary, btnSecondary, btnSm, tableHead } from "../lib/styles";
import { EmptyState, LoadingBlock, Modal, PageHeader, StatusBadge } from "../components/ui";
import { PatientForm } from "../components/PatientForm";
import { useToast } from "../components/Toast";
import type { Appointment, Bill, ClinicSettings, Patient, QueueEntry } from "../types";

export default function PatientDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [queueBusy, setQueueBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [record, visits, invoices] = await Promise.all([
        api.get<Patient>(`/api/patients/${id}`),
        api.get<Appointment[]>(`/api/patients/${id}/appointments`),
        api.get<Bill[]>(`/api/patients/${id}/bills`),
      ]);
      setPatient(record);
      setAppointments(visits);
      setBills(invoices);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load the patient record.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.get<ClinicSettings>("/api/settings").then(setSettings).catch(() => undefined);
  }, []);

  const addToQueue = async () => {
    if (!patient) return;
    setQueueBusy(true);
    try {
      const entry = await api.post<QueueEntry>("/api/queue", { patient_id: patient.id, priority: "normal" });
      toast.success(`Token #${entry.token_no} issued for ${patient.full_name}.`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not add the patient to the queue.");
    } finally {
      setQueueBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <LoadingBlock label="Loading patient record…" />
      </div>
    );
  }

  if (error || !patient) {
    return (
      <div className="card">
        <EmptyState
          icon={<UserRound className="h-6 w-6" />}
          title="Patient not available"
          description={error ?? "This record may have been removed."}
          action={
            <Link to="/patients" className={btnPrimary}>
              <ArrowLeft className="h-4 w-4" /> Back to patients
            </Link>
          }
        />
      </div>
    );
  }

  const totalBilled = bills.reduce((sum, bill) => sum + Number(bill.total_amount || 0), 0);
  const totalDue = bills.reduce((sum, bill) => sum + Number(bill.balance || 0), 0);

  return (
    <div>
      <PageHeader
        title={patient.full_name}
        subtitle={`${patient.patient_code} · Registered ${formatDate(patient.created_at)}`}
        actions={
          <>
            <Link to="/patients" className={`${btnGhost} ${btnSm}`}>
              <ArrowLeft className="h-3.5 w-3.5" /> All patients
            </Link>
            <button type="button" className={btnGhost} onClick={() => printRegistrationSlip(patient, settings)}>
              <Printer className="h-4 w-4" /> Print slip
            </button>
            <button type="button" className={btnSecondary} onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" /> Edit
            </button>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-1">
          <div className="flex items-center gap-3">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary-50 text-lg font-bold text-primary-700">
              {initials(patient.full_name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-bold text-navy">{patient.full_name}</p>
              <p className="text-xs text-slate-500">
                {patient.age} yrs · {patient.gender}
                {patient.blood_group ? ` · ${patient.blood_group}` : ""}
              </p>
            </div>
          </div>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-start justify-between gap-3">
              <dt className="text-slate-500">Mobile</dt>
              <dd className="flex items-center gap-1.5 font-medium text-slate-700">
                <Phone className="h-3.5 w-3.5 text-slate-400" /> {patient.mobile}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-slate-500">Email</dt>
              <dd className="truncate font-medium text-slate-700">{patient.email || "—"}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-slate-500">Date of birth</dt>
              <dd className="font-medium text-slate-700">{formatDate(patient.date_of_birth)}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-slate-500">Emergency</dt>
              <dd className="text-right font-medium text-slate-700">{patient.emergency_contact || "—"}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-slate-500">Allergies</dt>
              <dd className="text-right font-medium text-slate-700">{patient.allergies || "None recorded"}</dd>
            </div>
            <div className="border-t border-slate-100 pt-2.5">
              <dt className="text-slate-500">Address</dt>
              <dd className="mt-0.5 text-slate-700">{patient.address || "—"}</dd>
            </div>
            {patient.notes ? (
              <div className="border-t border-slate-100 pt-2.5">
                <dt className="text-slate-500">Reception notes</dt>
                <dd className="mt-0.5 text-slate-700">{patient.notes}</dd>
              </div>
            ) : null}
          </dl>

          <div className="mt-5 grid gap-2">
            <Link to={`/appointments?patient=${patient.id}&new=1`} className={btnPrimary}>
              <CalendarPlus className="h-4 w-4" /> Book appointment
            </Link>
            <Link to={`/billing?patient=${patient.id}&new=1`} className={btnSecondary}>
              <Receipt className="h-4 w-4" /> Create bill
            </Link>
            <button type="button" className={btnGhost} onClick={addToQueue} disabled={queueBusy}>
              <Ticket className="h-4 w-4" /> {queueBusy ? "Adding…" : "Add to today's queue"}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 text-center">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Billed</p>
              <p className="mt-1 text-sm font-bold text-navy">{inr(totalBilled)}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Outstanding</p>
              <p className={`mt-1 text-sm font-bold ${totalDue > 0 ? "text-rose-600" : "text-emerald-600"}`}>{inr(totalDue)}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
                <ClipboardList className="h-4 w-4 text-primary-600" /> Appointment history
              </h2>
              <Link to={`/appointments?patient=${patient.id}`} className={`${btnGhost} ${btnSm}`}>
                Open in appointments
              </Link>
            </div>
            {appointments.length === 0 ? (
              <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No appointments yet" description="Book the first visit for this patient." />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className={tableHead}>
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Time</th>
                      <th className="px-4 py-2.5">Doctor</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {appointments.map((appointment) => (
                      <tr key={appointment.id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{formatDate(appointment.appointment_date)}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{appointment.slot_time}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-navy">{appointment.doctor_name ?? "—"}</p>
                          <p className="text-[11px] text-slate-500">{appointment.department}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{humanize(appointment.visit_type)}</td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={appointment.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
                <FileText className="h-4 w-4 text-primary-600" /> Bills &amp; payments
              </h2>
              <span className="text-xs text-slate-500">{bills.length} record(s)</span>
            </div>
            {bills.length === 0 ? (
              <EmptyState icon={<FileText className="h-6 w-6" />} title="No bills raised" description="Generate a bill after the consultation." />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className={tableHead}>
                    <tr>
                      <th className="px-4 py-2.5">Bill</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Total</th>
                      <th className="px-4 py-2.5">Balance</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bills.map((bill) => (
                      <tr key={bill.id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-2.5 font-medium text-navy">{bill.bill_number}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{formatDate(bill.created_at)}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-700">{inr(bill.total_amount)}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-700">{inr(bill.balance)}</td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={bill.payment_status} />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => printReceipt(bill, settings)}>
                            <Printer className="h-3.5 w-3.5" /> Print
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal open={editOpen} title={`Edit ${patient.full_name}`} description={patient.patient_code} onClose={() => setEditOpen(false)} size="lg">
        <PatientForm
          patient={patient}
          onCancel={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            void load();
          }}
        />
      </Modal>

      <p className="mt-4 text-[11px] text-slate-400">
        Record last updated {formatDateTime(patient.created_at)}. Changes are audited for privacy compliance.
      </p>
    </div>
  );
}
