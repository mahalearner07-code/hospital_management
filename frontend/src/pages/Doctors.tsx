import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Clock, Pencil, Plus, Power, Stethoscope, UserPlus } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { inr, todayISO } from "../lib/format";
import { btnGhost, btnPrimary, btnSm, inputClass, selectClass } from "../lib/styles";
import { EmptyState, Field, LoadingBlock, Modal, PageHeader } from "../components/ui";
import { useToast } from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import type { Doctor } from "../types";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const DEPARTMENTS = ["General Medicine", "Cardiology", "Dermatology", "Orthopaedics", "Paediatrics", "Gynaecology", "ENT", "Ophthalmology", "Dentistry", "Physiotherapy"];

const emptyForm = {
  full_name: "",
  specialization: "",
  department: "General Medicine",
  qualification: "",
  phone: "",
  email: "",
  consultation_fee: "500",
  available_days: "Mon,Tue,Wed,Thu,Fri,Sat",
  start_time: "09:00",
  end_time: "17:00",
  slot_minutes: "15",
  room_number: "",
};

export default function Doctors() {
  const toast = useToast();
  const { isAdmin } = useAuth();

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [deactivating, setDeactivating] = useState<Doctor | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.get<Doctor[]>("/api/doctors");
      setDoctors(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load doctors.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    api.get<string[]>("/api/doctors/departments").then(setDepartments).catch(() => undefined);
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return doctors.filter((doctor) => {
      const matchesTerm =
        !term ||
        doctor.full_name.toLowerCase().includes(term) ||
        doctor.specialization.toLowerCase().includes(term) ||
        doctor.department.toLowerCase().includes(term);
      const matchesDepartment = !department || doctor.department === department;
      return matchesTerm && matchesDepartment;
    });
  }, [doctors, search, department]);

  const deactivate = async () => {
    if (!deactivating) return;
    setBusy(true);
    try {
      await api.del(`/api/doctors/${deactivating.id}`);
      toast.success(`${deactivating.full_name} deactivated. Existing appointments are preserved.`);
      setDeactivating(null);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not deactivate the doctor.");
    } finally {
      setBusy(false);
    }
  };

  const departmentOptions = departments.length ? departments : DEPARTMENTS;
  const todayKey = DAYS[(new Date(`${todayISO()}T00:00:00`).getDay() + 6) % 7];

  return (
    <div>
      <PageHeader
        title="Doctors"
        subtitle="Consultants, specialisations, fees and weekly availability."
        actions={
          <button
            type="button"
            className={btnPrimary}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" /> Add doctor
          </button>
        }
      />

      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <input className={`${inputClass} sm:col-span-2`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, specialisation or department" aria-label="Search doctors" />
        <select className={selectClass} value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Filter by department">
          <option value="">All departments</option>
          {departmentOptions.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <div className="flex items-center justify-end text-xs text-slate-500">{filtered.length} doctor(s)</div>
      </div>

      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : null}

      {loading ? (
        <div className="card">
          <LoadingBlock label="Loading doctors…" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Stethoscope className="h-6 w-6" />}
            title="No doctors found"
            description="Add your consultants to start booking appointments."
            action={
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Add doctor
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((doctor) => {
            const days = doctor.available_days.split(",").map((day) => day.trim()).filter(Boolean);
            const availableToday = doctor.is_active && days.includes(todayKey);
            return (
              <div key={doctor.id} className={`card flex flex-col p-5 ${doctor.is_active ? "" : "opacity-70"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-700">
                      <Stethoscope className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-navy">{doctor.full_name}</p>
                      <p className="truncate text-xs text-slate-500">{doctor.specialization}</p>
                    </div>
                  </div>
                  <span className={`chip ${availableToday ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                    {doctor.is_active ? (availableToday ? "Available today" : "Not today") : "Inactive"}
                  </span>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="font-semibold uppercase tracking-wide text-slate-400">Department</dt>
                    <dd className="mt-0.5 text-slate-700">{doctor.department}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold uppercase tracking-wide text-slate-400">Fee</dt>
                    <dd className="mt-0.5 font-semibold text-navy">{inr(doctor.consultation_fee)}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold uppercase tracking-wide text-slate-400">Hours</dt>
                    <dd className="mt-0.5 flex items-center gap-1 text-slate-700">
                      <Clock className="h-3 w-3 text-slate-400" /> {doctor.start_time}–{doctor.end_time}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold uppercase tracking-wide text-slate-400">Room</dt>
                    <dd className="mt-0.5 text-slate-700">{doctor.room_number || "—"}</dd>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap gap-1">
                  {DAYS.map((day) => (
                    <span key={day} className={`chip ${days.includes(day) ? "bg-primary-50 text-primary-700" : "bg-slate-100 text-slate-400"}`}>
                      {day}
                    </span>
                  ))}
                </div>

                <p className="mt-3 text-[11px] text-slate-500">
                  {doctor.qualification || "Qualification not recorded"} · {doctor.slot_minutes} min slots
                  {doctor.phone ? ` · ${doctor.phone}` : ""}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    className={`${btnGhost} ${btnSm}`}
                    onClick={() => {
                      setEditing(doctor);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                  {isAdmin && doctor.is_active ? (
                    <button type="button" className={`${btnGhost} ${btnSm} text-rose-600`} onClick={() => setDeactivating(doctor)}>
                      <Power className="h-3.5 w-3.5" /> Deactivate
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DoctorForm
        open={formOpen}
        doctor={editing}
        departments={departmentOptions}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={async () => {
          setFormOpen(false);
          setEditing(null);
          await load();
        }}
      />

      <Modal
        open={Boolean(deactivating)}
        title="Deactivate doctor"
        description="The profile is retained for historical appointments and billing."
        onClose={() => setDeactivating(null)}
        footer={
          <>
            <button type="button" className={btnGhost} onClick={() => setDeactivating(null)} disabled={busy}>
              Keep active
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
              onClick={deactivate}
              disabled={busy}
            >
              <Power className="h-4 w-4" /> Deactivate
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Deactivate <strong className="text-navy">{deactivating?.full_name}</strong>? New appointments cannot be booked with this doctor afterwards.
        </p>
      </Modal>
    </div>
  );
}

function DoctorForm({
  open,
  doctor,
  departments,
  onClose,
  onSaved,
}: {
  open: boolean;
  doctor: Doctor | null;
  departments: string[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [form, setForm] = useState({ ...emptyForm });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (doctor) {
      setForm({
        full_name: doctor.full_name,
        specialization: doctor.specialization,
        department: doctor.department,
        qualification: doctor.qualification ?? "",
        phone: doctor.phone ?? "",
        email: doctor.email ?? "",
        consultation_fee: String(doctor.consultation_fee),
        available_days: doctor.available_days,
        start_time: doctor.start_time,
        end_time: doctor.end_time,
        slot_minutes: String(doctor.slot_minutes),
        room_number: doctor.room_number ?? "",
      });
    } else {
      setForm({ ...emptyForm });
    }
    setError(null);
  }, [open, doctor]);

  const set = (key: keyof typeof emptyForm, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const selectedDays = form.available_days.split(",").map((day) => day.trim()).filter(Boolean);

  const toggleDay = (day: string) => {
    const next = selectedDays.includes(day) ? selectedDays.filter((value) => value !== day) : [...selectedDays, day];
    set("available_days", DAYS.filter((value) => next.includes(value)).join(","));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.full_name.trim().length < 3) return setError("Enter the doctor's full name.");
    if (!form.specialization.trim()) return setError("Enter the specialisation.");
    if (selectedDays.length === 0) return setError("Select at least one available day.");
    if (form.end_time <= form.start_time) return setError("End time must be after the start time.");
    if (Number(form.consultation_fee) < 0) return setError("Consultation fee cannot be negative.");

    const payload = {
      full_name: form.full_name.trim(),
      specialization: form.specialization.trim(),
      department: form.department,
      qualification: form.qualification.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      consultation_fee: Number(form.consultation_fee || 0),
      available_days: selectedDays.join(","),
      start_time: form.start_time,
      end_time: form.end_time,
      slot_minutes: Number(form.slot_minutes || 15),
      room_number: form.room_number.trim() || null,
    };

    setSaving(true);
    try {
      if (doctor) await api.put(`/api/doctors/${doctor.id}`, payload);
      else await api.post("/api/doctors", payload);
      toast.success(doctor ? "Doctor profile updated." : "Doctor added to the clinic.");
      await onSaved();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not save the doctor.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title={doctor ? `Edit ${doctor.full_name}` : "Add doctor"} description="Availability drives bookable appointment slots." onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name *">
            <input className={inputClass} value={form.full_name} onChange={(event) => set("full_name", event.target.value)} placeholder="Dr. Rohan Mehta" />
          </Field>
          <Field label="Specialisation *">
            <input className={inputClass} value={form.specialization} onChange={(event) => set("specialization", event.target.value)} placeholder="Interventional Cardiologist" />
          </Field>
          <Field label="Department *">
            <select className={selectClass} value={form.department} onChange={(event) => set("department", event.target.value)}>
              {departments.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Qualification">
            <input className={inputClass} value={form.qualification} onChange={(event) => set("qualification", event.target.value)} placeholder="MBBS, MD" />
          </Field>
          <Field label="Phone">
            <input className={inputClass} value={form.phone} onChange={(event) => set("phone", event.target.value)} placeholder="9876500000" />
          </Field>
          <Field label="Email">
            <input className={inputClass} type="email" value={form.email} onChange={(event) => set("email", event.target.value)} placeholder="doctor@clinic.in" />
          </Field>
          <Field label="Consultation fee (₹)">
            <input className={inputClass} type="number" min={0} value={form.consultation_fee} onChange={(event) => set("consultation_fee", event.target.value)} />
          </Field>
          <Field label="Room number">
            <input className={inputClass} value={form.room_number} onChange={(event) => set("room_number", event.target.value)} placeholder="OPD 3" />
          </Field>
          <Field label="Start time">
            <input className={inputClass} type="time" value={form.start_time} onChange={(event) => set("start_time", event.target.value)} />
          </Field>
          <Field label="End time">
            <input className={inputClass} type="time" value={form.end_time} onChange={(event) => set("end_time", event.target.value)} />
          </Field>
          <Field label="Slot duration (minutes)">
            <select className={selectClass} value={form.slot_minutes} onChange={(event) => set("slot_minutes", event.target.value)}>
              {["10", "15", "20", "30", "45", "60"].map((value) => (
                <option key={value} value={value}>
                  {value} minutes
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div>
          <span className="label">Available days *</span>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  selectedDays.includes(day) ? "border-primary bg-primary-50 text-primary-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {day}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={saving}>
            {doctor ? "Save changes" : "Add doctor"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
