import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  RefreshCw,
  Ticket,
  XCircle,
} from "lucide-react";
import { api, ApiError, buildQuery } from "../lib/api";
import { formatDate, formatDayShort, humanize, todayISO } from "../lib/format";
import { btnGhost, btnPrimary, btnSecondary, btnSm, inputClass, selectClass, tableHead, textareaClass } from "../lib/styles";
import { EmptyState, Field, LoadingBlock, Modal, PageHeader, Spinner, StatusBadge } from "../components/ui";
import { PatientPicker } from "../components/PatientPicker";
import { useToast } from "../components/Toast";
import type { Appointment, Availability, Doctor, Patient } from "../types";

type View = "day" | "week" | "month";

const STATUSES = ["scheduled", "confirmed", "completed", "cancelled", "no_show"];

const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const parse = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

const addDays = (value: string, days: number) => {
  const date = parse(value);
  date.setDate(date.getDate() + days);
  return iso(date);
};

const startOfWeek = (value: string) => {
  const date = parse(value);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return iso(date);
};

const shiftMonth = (value: string, delta: number) => {
  const date = parse(value);
  return iso(new Date(date.getFullYear(), date.getMonth() + delta, 1));
};

export default function Appointments() {
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const [view, setView] = useState<View>("day");
  const [anchor, setAnchor] = useState(todayISO());
  const [doctorId, setDoctorId] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");

  const [items, setItems] = useState<Appointment[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(searchParams.get("new") === "1");
  const [presetPatient, setPresetPatient] = useState<Patient | null>(null);
  const [reschedule, setReschedule] = useState<Appointment | null>(null);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    api
      .get<Doctor[]>("/api/doctors")
      .then((list) => setDoctors(list.filter((doctor) => doctor.is_active)))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const patientId = searchParams.get("patient");
    if (!patientId) return;
    api
      .get<Patient>(`/api/patients/${patientId}`)
      .then(setPresetPatient)
      .catch(() => undefined);
  }, [searchParams]);

  const range = useMemo(() => {
    if (view === "day") return { from: anchor, to: anchor };
    if (view === "week") {
      const start = startOfWeek(anchor);
      return { from: start, to: addDays(start, 6) };
    }
    const date = parse(anchor);
    return { from: iso(new Date(date.getFullYear(), date.getMonth(), 1)), to: iso(new Date(date.getFullYear(), date.getMonth() + 1, 0)) };
  }, [view, anchor]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<Appointment[]>(
        `/api/appointments${buildQuery({
          from: range.from,
          to: range.to,
          doctor_id: doctorId || undefined,
          status: status || undefined,
          search: debounced || undefined,
          limit: 1000,
        })}`
      );
      setItems(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load appointments.");
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, doctorId, status, debounced]);

  useEffect(() => {
    void load();
  }, [load]);

  const step = (direction: number) => {
    if (view === "day") setAnchor((current) => addDays(current, direction));
    else if (view === "week") setAnchor((current) => addDays(current, direction * 7));
    else setAnchor((current) => shiftMonth(current, direction));
  };

  const checkIn = async (appointment: Appointment) => {
    try {
      const response = await api.post<{ token_no?: number }>(`/api/appointments/${appointment.id}/check-in`, {});
      toast.success(response?.token_no ? `Checked in — queue token #${response.token_no}.` : `${appointment.patient_name ?? "Patient"} checked in.`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Check-in failed.");
    }
  };

  const confirmCancel = async () => {
    if (!cancelling) return;
    setBusy(true);
    try {
      await api.post(`/api/appointments/${cancelling.id}/cancel`, { reason: cancelReason.trim() || "Cancelled by reception" });
      toast.success("Appointment cancelled.");
      setCancelling(null);
      setCancelReason("");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not cancel the appointment.");
    } finally {
      setBusy(false);
    }
  };

  const byDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appointment of items) {
      const key = appointment.appointment_date.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), appointment]);
    }
    for (const list of map.values()) list.sort((a, b) => a.slot_time.localeCompare(b.slot_time));
    return map;
  }, [items]);

  const active = items.filter((appointment) => appointment.status !== "cancelled").length;

  const periodLabel = useMemo(() => {
    if (view === "day")
      return new Date(`${anchor}T00:00:00`).toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    if (view === "week") return `${formatDayShort(range.from)} – ${formatDayShort(range.to)}`;
    return parse(anchor).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  }, [view, anchor, range]);

  return (
    <div>
      <PageHeader
        title="Appointments"
        subtitle="Book, reschedule and track every consultation in the clinic."
        actions={
          <>
            <div className="flex rounded-xl border border-slate-200 bg-white p-0.5">
              {(["day", "week", "month"] as View[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setView(option)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                    view === option ? "bg-primary text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
            <button type="button" className={btnPrimary} onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New appointment
            </button>
          </>
        }
      />

      <div className="card mb-4 flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <button type="button" className={btnGhost} onClick={() => step(-1)} aria-label="Previous period">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" className={btnGhost} onClick={() => setAnchor(todayISO())}>
            Today
          </button>
          <button type="button" className={btnGhost} onClick={() => step(1)} aria-label="Next period">
            <ChevronRight className="h-4 w-4" />
          </button>
          <div className="ml-1">
            <p className="text-sm font-bold text-navy">{periodLabel}</p>
            <p className="text-[11px] text-slate-500">{active} active appointment(s)</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <select className={selectClass} value={doctorId} onChange={(event) => setDoctorId(event.target.value)} aria-label="Filter by doctor">
            <option value="">All doctors</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.full_name}
              </option>
            ))}
          </select>
          <select className={selectClass} value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status">
            <option value="">All statuses</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {humanize(value)}
              </option>
            ))}
          </select>
          <input
            className={`${inputClass} sm:w-52`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Patient name or ID"
            aria-label="Search appointments"
          />
          <button type="button" className={btnGhost} onClick={() => void load()} aria-label="Refresh appointments">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : null}

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingBlock label="Loading appointments…" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-6 w-6" />}
            title="No appointments in this period"
            description="Change the date range or book a new appointment."
            action={
              <button type="button" className={btnPrimary} onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> New appointment
              </button>
            }
          />
        ) : view === "day" ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className={tableHead}>
                <tr>
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-4 py-2.5">Patient</th>
                  <th className="px-4 py-2.5">Doctor</th>
                  <th className="px-4 py-2.5">Visit</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((appointment) => (
                  <tr key={appointment.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-navy">{appointment.slot_time}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy">{appointment.patient_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {appointment.patient_code} · {appointment.patient_mobile}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-700">{appointment.doctor_name}</p>
                      <p className="text-[11px] text-slate-500">{appointment.department}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="chip bg-slate-100 text-slate-600">{humanize(appointment.visit_type)}</span>
                      {appointment.queue_token ? (
                        <span className="ml-1 chip bg-primary-50 text-primary-700">
                          <Ticket className="mr-1 h-3 w-3" /> #{appointment.queue_token}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={appointment.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {appointment.status === "scheduled" || appointment.status === "confirmed" ? (
                          <button type="button" className={`${btnGhost} ${btnSm} text-emerald-700`} onClick={() => void checkIn(appointment)}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Check in
                          </button>
                        ) : null}
                        {appointment.status !== "cancelled" && appointment.status !== "completed" ? (
                          <>
                            <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => setReschedule(appointment)}>
                              <Clock className="h-3.5 w-3.5" /> Reschedule
                            </button>
                            <button type="button" className={`${btnGhost} ${btnSm} text-rose-600`} onClick={() => setCancelling(appointment)}>
                              <XCircle className="h-3.5 w-3.5" /> Cancel
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : view === "week" ? (
          <div className="grid gap-2 overflow-x-auto p-3 md:grid-cols-7">
            {Array.from({ length: 7 }).map((_, index) => {
              const day = addDays(range.from, index);
              const list = byDate.get(day) ?? [];
              const isToday = day === todayISO();
              return (
                <div key={day} className={`rounded-xl border p-2 ${isToday ? "border-primary-300 bg-primary-50/40" : "border-slate-200 bg-white"}`}>
                  <p className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    {formatDayShort(day)}
                    <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] text-slate-500 ring-1 ring-slate-200">{list.length}</span>
                  </p>
                  <div className="space-y-1.5">
                    {list.length === 0 ? <p className="px-1 py-2 text-[11px] text-slate-400">No visits</p> : null}
                    {list.map((appointment) => (
                      <div key={appointment.id} className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-slate-200">
                        <p className="text-[11px] font-bold text-primary-700">{appointment.slot_time}</p>
                        <p className="truncate text-xs font-semibold text-navy">{appointment.patient_name}</p>
                        <p className="truncate text-[10px] text-slate-500">{appointment.doctor_name}</p>
                        <div className="mt-1">
                          <StatusBadge status={appointment.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-3">
            <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-500">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {(() => {
                const first = parse(range.from);
                const start = startOfWeek(iso(first));
                return Array.from({ length: 42 }).map((_, index) => {
                  const day = addDays(start, index);
                  const list = byDate.get(day) ?? [];
                  const inMonth = day.slice(0, 7) === range.from.slice(0, 7);
                  const isToday = day === todayISO();
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        setAnchor(day);
                        setView("day");
                      }}
                      className={`min-h-[74px] rounded-lg border p-1.5 text-left transition hover:border-primary-300 ${
                        inMonth ? "border-slate-200 bg-white" : "border-slate-100 bg-slate-50/60 text-slate-400"
                      } ${isToday ? "ring-2 ring-primary-300" : ""}`}
                    >
                      <span className={`text-[11px] font-bold ${inMonth ? "text-navy" : "text-slate-400"}`}>{Number(day.slice(8, 10))}</span>
                      <div className="mt-1 space-y-0.5">
                        {list.slice(0, 2).map((appointment) => (
                          <p key={appointment.id} className="truncate rounded bg-primary-50 px-1 py-0.5 text-[10px] text-primary-700">
                            {appointment.slot_time} {appointment.patient_name}
                          </p>
                        ))}
                        {list.length > 2 ? <p className="text-[10px] font-semibold text-slate-500">+{list.length - 2} more</p> : null}
                      </div>
                    </button>
                  );
                });
              })()}
            </div>
          </div>
        )}
      </div>

      <AppointmentForm
        open={createOpen}
        doctors={doctors}
        presetPatient={presetPatient}
        onClose={() => {
          setCreateOpen(false);
          setPresetPatient(null);
        }}
        onSaved={async () => {
          setCreateOpen(false);
          setPresetPatient(null);
          await load();
        }}
      />

      <RescheduleForm
        appointment={reschedule}
        doctors={doctors}
        onClose={() => setReschedule(null)}
        onSaved={async () => {
          setReschedule(null);
          await load();
        }}
      />

      <Modal
        open={Boolean(cancelling)}
        title="Cancel appointment"
        description={cancelling ? `${cancelling.patient_name} · ${formatDate(cancelling.appointment_date)} ${cancelling.slot_time}` : undefined}
        onClose={() => setCancelling(null)}
        footer={
          <>
            <button type="button" className={btnGhost} onClick={() => setCancelling(null)} disabled={busy}>
              Keep appointment
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
              onClick={confirmCancel}
              disabled={busy}
            >
              {busy ? <Spinner className="h-4 w-4" /> : <XCircle className="h-4 w-4" />} Cancel appointment
            </button>
          </>
        }
      >
        <Field label="Reason (optional)">
          <textarea className={textareaClass} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="e.g. Patient requested to reschedule" />
        </Field>
      </Modal>
    </div>
  );
}

function AppointmentForm({
  open,
  doctors,
  presetPatient,
  onClose,
  onSaved,
}: {
  open: boolean;
  doctors: Doctor[];
  presetPatient: Patient | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [patient, setPatient] = useState<Patient | null>(presetPatient);
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [slot, setSlot] = useState("");
  const [visitType, setVisitType] = useState<"new" | "follow_up">("new");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [addToQueue, setAddToQueue] = useState(true);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (presetPatient) setPatient(presetPatient);
  }, [presetPatient]);

  useEffect(() => {
    if (!open) {
      setSlot("");
      setAvailability(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !doctorId || !date) {
      setAvailability(null);
      return;
    }
    setLoadingSlots(true);
    setSlot("");
    api
      .get<Availability>(`/api/doctors/${doctorId}/availability${buildQuery({ date })}`)
      .then((data) => setAvailability(data))
      .catch(() => setAvailability(null))
      .finally(() => setLoadingSlots(false));
  }, [open, doctorId, date]);

  const selectedDoctor = doctors.find((doctor) => String(doctor.id) === doctorId);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!patient) return setError("Select a registered patient.");
    if (!doctorId) return setError("Select a doctor.");
    if (!slot) return setError("Select an available time slot.");

    setSaving(true);
    try {
      const created = await api.post<Appointment>("/api/appointments", {
        patient_id: patient.id,
        doctor_id: Number(doctorId),
        appointment_date: date,
        slot_time: slot,
        visit_type: visitType,
        reason: reason.trim() || null,
        notes: notes.trim() || null,
        add_to_queue: addToQueue,
      });
      toast.success(
        created.queue_token
          ? `Appointment booked — queue token #${created.queue_token}.`
          : `Appointment booked for ${patient.full_name} at ${slot}.`
      );
      setPatient(null);
      setDoctorId("");
      setSlot("");
      setReason("");
      setNotes("");
      await onSaved();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not book the appointment.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="New appointment" description="Slots already booked for the selected doctor are disabled." onClose={onClose} size="lg">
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
          <Field label="Doctor *">
            <select className={selectClass} value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
              <option value="">Select doctor</option>
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.full_name} — {doctor.department}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Appointment date *">
            <input className={inputClass} type="date" min={todayISO()} value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </div>

        <div>
          <span className="label">Time slot *</span>
          {!doctorId ? (
            <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">Select a doctor to see available slots.</p>
          ) : loadingSlots ? (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-4 text-xs text-slate-500">
              <Spinner className="h-4 w-4 text-primary-500" /> Checking availability…
            </div>
          ) : !availability || availability.slots.length === 0 ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs font-medium text-amber-700">
              {selectedDoctor?.full_name} does not consult on this date. Available days: {availability?.available_days ?? selectedDoctor?.available_days}.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {availability.slots.map((info) => (
                <button
                  key={info.time}
                  type="button"
                  disabled={!info.available}
                  onClick={() => setSlot(info.time)}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                    slot === info.time
                      ? "border-primary bg-primary text-white"
                      : info.available
                        ? "border-slate-200 bg-white text-slate-700 hover:border-primary-300 hover:bg-primary-50"
                        : "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through"
                  }`}
                >
                  {info.time}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Visit type">
            <select className={selectClass} value={visitType} onChange={(event) => setVisitType(event.target.value as "new" | "follow_up")}>
              <option value="new">New visit</option>
              <option value="follow_up">Follow-up visit</option>
            </select>
          </Field>
          <Field label="Consultation fee">
            <input className={inputClass} value={selectedDoctor ? `₹${selectedDoctor.consultation_fee}` : "—"} readOnly disabled />
          </Field>
        </div>

        <Field label="Reason for visit">
          <input className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Fever and throat pain" />
        </Field>
        <Field label="Reception notes">
          <textarea className={textareaClass} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional notes for the doctor or staff" />
        </Field>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={addToQueue}
            onChange={(event) => setAddToQueue(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary-300"
          />
          Add this patient to today&apos;s queue with a token
        </label>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={btnSecondary} disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />} Book appointment
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RescheduleForm({
  appointment,
  doctors,
  onClose,
  onSaved,
}: {
  appointment: Appointment | null;
  doctors: Doctor[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!appointment) return;
    setDate(appointment.appointment_date.slice(0, 10));
    setSlot(appointment.slot_time);
    setError(null);
  }, [appointment]);

  useEffect(() => {
    if (!appointment || !date) return;
    setLoading(true);
    api
      .get<Availability>(`/api/doctors/${appointment.doctor_id}/availability${buildQuery({ date })}`)
      .then(setAvailability)
      .catch(() => setAvailability(null))
      .finally(() => setLoading(false));
  }, [appointment, date]);

  const submit = async () => {
    if (!appointment) return;
    setError(null);
    if (!slot) return setError("Choose a new time slot.");
    setSaving(true);
    try {
      await api.put(`/api/appointments/${appointment.id}`, { appointment_date: date, slot_time: slot });
      toast.success(`Rescheduled to ${formatDate(date)} at ${slot}.`);
      await onSaved();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not reschedule the appointment.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const doctorName = doctors.find((doctor) => doctor.id === appointment?.doctor_id)?.full_name ?? appointment?.doctor_name;

  return (
    <Modal open={Boolean(appointment)} title="Reschedule appointment" description={appointment ? `${appointment.patient_name} · ${doctorName}` : undefined} onClose={onClose}>
      <div className="space-y-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}
        <Field label="New date">
          <input className={inputClass} type="date" min={todayISO()} value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <div>
          <span className="label">Available slots</span>
          {loading ? (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-4 text-xs text-slate-500">
              <Spinner className="h-4 w-4 text-primary-500" /> Checking availability…
            </div>
          ) : !availability || availability.slots.length === 0 ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs font-medium text-amber-700">
              No slots on this date. Available days: {availability?.available_days ?? "—"}.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {availability.slots.map((info) => {
                const isCurrent = appointment?.appointment_date.slice(0, 10) === date && appointment?.slot_time === info.time;
                return (
                  <button
                    key={info.time}
                    type="button"
                    disabled={!info.available && !isCurrent}
                    onClick={() => setSlot(info.time)}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                      slot === info.time
                        ? "border-primary bg-primary text-white"
                        : info.available || isCurrent
                          ? "border-slate-200 bg-white text-slate-700 hover:border-primary-300 hover:bg-primary-50"
                          : "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through"
                    }`}
                  >
                    {info.time}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className={btnPrimary} onClick={submit} disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <Clock className="h-4 w-4" />} Save new slot
          </button>
        </div>
      </div>
    </Modal>
  );
}
