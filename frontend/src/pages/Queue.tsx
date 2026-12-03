import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  PlayCircle,
  Plus,
  Printer,
  RefreshCw,
  Siren,
  Ticket,
  Users,
  XCircle,
} from "lucide-react";
import { api, ApiError, buildQuery } from "../lib/api";
import { formatTime, todayISO } from "../lib/format";
import { printTokenSlip } from "../lib/print";
import { btnGhost, btnPrimary, btnSecondary, btnSm, selectClass, tableHead, textareaClass } from "../lib/styles";
import { EmptyState, Field, LoadingBlock, Modal, PageHeader, StatCard, StatusBadge } from "../components/ui";
import { PatientPicker } from "../components/PatientPicker";
import { useToast } from "../components/Toast";
import type { ClinicSettings, Doctor, Patient, QueueEntry, QueueStats } from "../types";

const ACTIONS: Record<string, { label: string; next: string; tone: string }> = {
  waiting: { label: "Call patient", next: "call", tone: "text-primary-700" },
  called: { label: "Start consult", next: "start", tone: "text-emerald-700" },
  consulting: { label: "Complete", next: "complete", tone: "text-emerald-700" },
};

export default function Queue() {
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [entries, setEntries] = useState<QueueEntry[]>([]);
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [list, summary] = await Promise.all([
          api.get<QueueEntry[]>(`/api/queue${buildQuery({ date })}`),
          api.get<QueueStats>(`/api/queue/stats${buildQuery({ date })}`),
        ]);
        setEntries(list);
        setStats(summary);
      } catch (err) {
        if (!silent) setError(err instanceof ApiError ? err.message : "Could not load the queue.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [date]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api
      .get<Doctor[]>("/api/doctors")
      .then((list) => setDoctors(list.filter((doctor) => doctor.is_active)))
      .catch(() => undefined);
    api.get<ClinicSettings>("/api/settings").then(setSettings).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => void load(true), 20000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, load]);

  const grouped = useMemo(() => {
    const bucket: Record<string, QueueEntry[]> = { waiting: [], called: [], consulting: [], completed: [], cancelled: [] };
    for (const entry of entries) {
      bucket[entry.status] = [...(bucket[entry.status] ?? []), entry];
    }
    bucket.waiting.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority === "emergency" ? -1 : 1;
      return a.token_no - b.token_no;
    });
    return bucket;
  }, [entries]);

  const transition = async (entry: QueueEntry, action: string) => {
    setBusyId(entry.id);
    try {
      await api.post(`/api/queue/${entry.id}/${action}`, {});
      toast.success(`${entry.patient_name ?? "Patient"} — ${action === "call" ? "called" : action === "start" ? "consultation started" : action === "complete" ? "consultation completed" : "queue entry cancelled"}.`);
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not update the queue.");
    } finally {
      setBusyId(null);
    }
  };

  const callNext = async () => {
    try {
      const entry = await api.post<QueueEntry>("/api/queue/call-next", {});
      toast.success(`Now calling token #${entry.token_no} — ${entry.patient_name ?? "patient"}.`);
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No waiting patients to call.");
    }
  };

  const togglePriority = async (entry: QueueEntry) => {
    try {
      await api.put(`/api/queue/${entry.id}/priority`, { priority: entry.priority === "emergency" ? "normal" : "emergency" });
      await load(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not update priority.");
    }
  };

  const nowServing = grouped.called[0] ?? grouped.consulting[0] ?? null;

  return (
    <div>
      <PageHeader
        title="Patient queue"
        subtitle="Live token queue for today — call, consult and complete in order."
        actions={
          <>
            <input className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="Queue date" />
            <button type="button" className={btnGhost} onClick={() => void load()} aria-label="Refresh queue">
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
            <button type="button" className={btnSecondary} onClick={callNext} disabled={grouped.waiting.length === 0}>
              <BellRing className="h-4 w-4" /> Call next
            </button>
            <button type="button" className={btnPrimary} onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Add patient
            </button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Waiting" value={stats?.waiting ?? 0} icon={<Users className="h-5 w-5" />} hint="Including emergency priority" tone="amber" />
        <StatCard label="Called / consulting" value={(stats?.called ?? 0) + (stats?.consulting ?? 0)} icon={<PlayCircle className="h-5 w-5" />} hint="With the doctor now" tone="primary" />
        <StatCard label="Completed" value={stats?.completed ?? 0} icon={<CheckCircle2 className="h-5 w-5" />} hint="Consultations finished" tone="emerald" />
        <StatCard label="Now serving" value={stats?.now_serving_token ? `#${stats.now_serving_token}` : "—"} icon={<Ticket className="h-5 w-5" />} hint="Current token" tone="indigo" />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-100 bg-primary-50/60 px-4 py-2.5">
        <p className="text-xs font-medium text-primary-800">
          {nowServing ? `Token #${nowServing.token_no} · ${nowServing.patient_name} ${nowServing.doctor_name ? `with ${nowServing.doctor_name}` : ""}` : "No patient is currently with the doctor."}
        </p>
        <label className="flex items-center gap-2 text-[11px] font-semibold text-primary-800">
          <input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} className="h-3.5 w-3.5 rounded border-primary-300 text-primary" />
          Auto-refresh every 20s
        </label>
      </div>

      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : null}

      {loading ? (
        <div className="card">
          <LoadingBlock label="Loading today's queue…" />
        </div>
      ) : entries.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Ticket className="h-6 w-6" />}
            title="Queue is empty"
            description="Add a patient or check in a booked appointment to generate the first token of the day."
            action={
              <button type="button" className={btnPrimary} onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" /> Add patient to queue
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card overflow-hidden lg:col-span-2">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
                <Users className="h-4 w-4 text-primary-600" /> Waiting ({grouped.waiting.length})
              </h2>
              <span className="text-[11px] text-slate-500">Emergency patients are served first</span>
            </div>
            {grouped.waiting.length === 0 ? (
              <EmptyState title="No one is waiting" description="The waiting list will appear here as patients are added." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {grouped.waiting.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-sm font-bold ${
                        entry.priority === "emergency" ? "bg-rose-50 text-rose-600" : "bg-primary-50 text-primary-700"
                      }`}
                    >
                      #{entry.token_no}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-navy">
                        {entry.patient_name}
                        {entry.priority === "emergency" ? <Siren className="h-3.5 w-3.5 text-rose-500" /> : null}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {entry.patient_code} · {entry.patient_mobile} {entry.doctor_name ? `· ${entry.doctor_name}` : ""}
                      </p>
                      {entry.notes ? <p className="truncate text-[11px] text-amber-600">{entry.notes}</p> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">{formatTime(entry.created_at)}</span>
                      <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => void togglePriority(entry)}>
                        {entry.priority === "emergency" ? "Normal" : "Emergency"}
                      </button>
                      <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => printTokenSlip(entry, settings)}>
                        <Printer className="h-3.5 w-3.5" /> Slip
                      </button>
                      <button type="button" className={`${btnPrimary} ${btnSm}`} onClick={() => void transition(entry, "call")} disabled={busyId === entry.id}>
                        <ArrowRight className="h-3.5 w-3.5" /> Call
                      </button>
                      <button type="button" className={`${btnGhost} ${btnSm} text-rose-600`} onClick={() => void transition(entry, "cancel")} disabled={busyId === entry.id}>
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-4">
            {(["called", "consulting"] as const).map((key) => (
              <div key={key} className="card overflow-hidden">
                <div className="border-b border-slate-200 px-4 py-2.5">
                  <h2 className="text-sm font-bold text-navy">{key === "called" ? "Called" : "In consultation"}</h2>
                </div>
                {grouped[key].length === 0 ? (
                  <p className="px-4 py-5 text-center text-xs text-slate-500">Nobody here right now.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {grouped[key].map((entry) => (
                      <li key={entry.id} className="px-4 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-navy">
                            #{entry.token_no} · {entry.patient_name}
                          </p>
                          <StatusBadge status={entry.status} />
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">{entry.doctor_name ?? "Any doctor"}</p>
                        <div className="mt-2 flex gap-1.5">
                          <button
                            type="button"
                            className={`${btnPrimary} ${btnSm}`}
                            onClick={() => void transition(entry, ACTIONS[entry.status].next)}
                            disabled={busyId === entry.id}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> {ACTIONS[entry.status].label}
                          </button>
                          <button type="button" className={`${btnGhost} ${btnSm} text-rose-600`} onClick={() => void transition(entry, "cancel")} disabled={busyId === entry.id}>
                            Cancel
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}

            <div className="card overflow-hidden">
              <div className="border-b border-slate-200 px-4 py-2.5">
                <h2 className="text-sm font-bold text-navy">Finished today</h2>
              </div>
              <div className="max-h-56 overflow-y-auto thin-scroll">
                {grouped.completed.length + grouped.cancelled.length === 0 ? (
                  <p className="px-4 py-5 text-center text-xs text-slate-500">No completed consultations yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {[...grouped.completed, ...grouped.cancelled].map((entry) => (
                      <li key={entry.id} className="flex items-center justify-between gap-2 px-4 py-2">
                        <span className="truncate text-slate-600">
                          #{entry.token_no} {entry.patient_name}
                        </span>
                        <StatusBadge status={entry.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <AddToQueueModal
        open={addOpen}
        doctors={doctors}
        settings={settings}
        onClose={() => setAddOpen(false)}
        onAdded={async () => {
          setAddOpen(false);
          await load(true);
        }}
      />
    </div>
  );
}

function AddToQueueModal({
  open,
  doctors,
  settings,
  onClose,
  onAdded,
}: {
  open: boolean;
  doctors: Doctor[];
  settings: ClinicSettings | null;
  onClose: () => void;
  onAdded: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [doctorId, setDoctorId] = useState("");
  const [priority, setPriority] = useState<"normal" | "emergency">("normal");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!patient) return setError("Select a registered patient.");
    setSaving(true);
    setError(null);
    try {
      const entry = await api.post<QueueEntry>("/api/queue", {
        patient_id: patient.id,
        doctor_id: doctorId ? Number(doctorId) : null,
        priority,
        notes: notes.trim() || null,
      });
      toast.success(`Token #${entry.token_no} issued for ${patient.full_name}.`);
      printTokenSlip(entry, settings);
      setPatient(null);
      setDoctorId("");
      setPriority("normal");
      setNotes("");
      await onAdded();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not add the patient to the queue.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Add patient to queue" description="A daily token number is generated automatically." onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}
        <Field label="Patient *">
          <PatientPicker value={patient} onChange={setPatient} />
        </Field>
        <Field label="Doctor (optional)">
          <select className={selectClass} value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
            <option value="">Any available doctor</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.full_name} — {doctor.department}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority">
          <div className="flex gap-2">
            {(["normal", "emergency"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setPriority(value)}
                className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold capitalize transition ${
                  priority === value ? "border-primary bg-primary-50 text-primary-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Notes">
          <textarea className={textareaClass} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. Wheelchair assistance needed" />
        </Field>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={saving}>
            <Ticket className="h-4 w-4" /> Issue token
          </button>
        </div>
      </form>
    </Modal>
  );
}
