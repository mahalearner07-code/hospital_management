import { useState } from "react";
import { AlertCircle, Save } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { ageFromDob } from "../lib/format";
import { btnGhost, btnPrimary, inputClass, selectClass, textareaClass } from "../lib/styles";
import { Field, Spinner } from "./ui";
import { useToast } from "./Toast";
import type { Patient } from "../types";

const GENDERS = ["Female", "Male", "Other"];
const BLOOD_GROUPS = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

interface FormState {
  full_name: string;
  date_of_birth: string;
  age: string;
  gender: string;
  mobile: string;
  email: string;
  address: string;
  emergency_contact: string;
  blood_group: string;
  allergies: string;
  notes: string;
}

function toForm(patient: Patient | null): FormState {
  return {
    full_name: patient?.full_name ?? "",
    date_of_birth: patient?.date_of_birth?.slice(0, 10) ?? "",
    age: patient ? String(patient.age ?? "") : "",
    gender: patient?.gender ?? "",
    mobile: patient?.mobile ?? "",
    email: patient?.email ?? "",
    address: patient?.address ?? "",
    emergency_contact: patient?.emergency_contact ?? "",
    blood_group: patient?.blood_group ?? "",
    allergies: patient?.allergies ?? "",
    notes: patient?.notes ?? "",
  };
}

export function PatientForm({
  patient,
  onSaved,
  onCancel,
}: {
  patient?: Patient | null;
  onSaved: (patient: Patient) => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(() => toForm(patient ?? null));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof FormState, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const computedAge = form.date_of_birth ? ageFromDob(form.date_of_birth) : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (form.full_name.trim().length < 2) {
      setError("Please enter the patient's full name.");
      return;
    }
    if (!/^\d{10}$/.test(form.mobile.trim())) {
      setError("Mobile number must be exactly 10 digits.");
      return;
    }
    if (!form.gender) {
      setError("Please select a gender.");
      return;
    }
    const age = form.date_of_birth ? computedAge : Number(form.age);
    if (!age || age <= 0 || age > 120) {
      setError("Provide a valid date of birth or an age between 1 and 120.");
      return;
    }

    const payload = {
      full_name: form.full_name.trim(),
      date_of_birth: form.date_of_birth || null,
      age,
      gender: form.gender,
      mobile: form.mobile.trim(),
      email: form.email.trim() || null,
      address: form.address.trim() || null,
      emergency_contact: form.emergency_contact.trim() || null,
      blood_group: form.blood_group || null,
      allergies: form.allergies.trim() || null,
      notes: form.notes.trim() || null,
    };

    setSaving(true);
    try {
      const saved = patient
        ? await api.put<Patient>(`/api/patients/${patient.id}`, payload)
        : await api.post<Patient>("/api/patients", payload);
      toast.success(patient ? "Patient details updated." : `Patient registered as ${saved.patient_code}.`);
      onSaved(saved);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not save the patient.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name *" className="sm:col-span-2">
          <input className={inputClass} value={form.full_name} onChange={(e) => set("full_name", e.target.value)} placeholder="e.g. Ananya Sharma" />
        </Field>
        <Field label="Mobile number *" hint="10-digit Indian mobile number">
          <input
            className={inputClass}
            value={form.mobile}
            inputMode="numeric"
            maxLength={10}
            onChange={(e) => set("mobile", e.target.value.replace(/\D/g, ""))}
            placeholder="9876543210"
          />
        </Field>
        <Field label="Gender *">
          <select
            aria-label="Gender"
            className={selectClass}
            value={form.gender}
            onChange={(e) => set("gender", e.target.value)}
          >
            <option value="">Select gender</option>
            {GENDERS.map((gender) => (
              <option key={gender} value={gender}>
                {gender}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date of birth">
          <input className={inputClass} type="date" max={new Date().toISOString().slice(0, 10)} value={form.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} />
        </Field>
        <Field label="Age" hint={computedAge !== null ? "Calculated from date of birth" : "Years"}>
          <input
            className={inputClass}
            type="number"
            min={0}
            max={120}
            value={form.date_of_birth && computedAge !== null ? String(computedAge) : form.age}
            disabled={Boolean(form.date_of_birth)}
            onChange={(e) => set("age", e.target.value)}
            placeholder="e.g. 34"
          />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="patient@example.com" />
        </Field>
        <Field label="Blood group">
          <select className={selectClass} value={form.blood_group} onChange={(e) => set("blood_group", e.target.value)}>
            {BLOOD_GROUPS.map((group) => (
              <option key={group} value={group}>
                {group || "Not known"}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Emergency contact">
          <input className={inputClass} value={form.emergency_contact} onChange={(e) => set("emergency_contact", e.target.value)} placeholder="Name / 10-digit number" />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <textarea className={textareaClass} value={form.address} onChange={(e) => set("address", e.target.value)} placeholder="House, street, area, city, PIN" />
        </Field>
        <Field label="Known allergies">
          <input className={inputClass} value={form.allergies} onChange={(e) => set("allergies", e.target.value)} placeholder="e.g. Penicillin" />
        </Field>
        <Field label="Notes">
          <input className={inputClass} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Any reception note" />
        </Field>
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
        <button type="button" className={btnGhost} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className={btnPrimary} disabled={saving}>
          {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {patient ? "Save changes" : "Register patient"}
        </button>
      </div>
    </form>
  );
}
