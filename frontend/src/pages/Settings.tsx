import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Save,
  ScrollText,
  ShieldCheck,
  UserCog,
} from "lucide-react";
import { api, ApiError, buildQuery } from "../lib/api";
import { formatDateTime, humanize } from "../lib/format";
import { btnGhost, btnPrimary, btnSm, inputClass, selectClass, tableHead, textareaClass } from "../lib/styles";
import { EmptyState, Field, LoadingBlock, Modal, PageHeader, StatusBadge } from "../components/ui";
import { useToast } from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import type { AuditEntry, ClinicSettings, User } from "../types";

export default function Settings() {
  const { user, isAdmin } = useAuth();

  return (
    <div>
      <PageHeader title="Clinic settings" subtitle="Clinic profile, staff access, security and the audit trail." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ClinicProfile isAdmin={isAdmin} />
        <ChangePassword />
        {isAdmin ? <StaffAccounts currentUser={user} /> : null}
        {isAdmin ? <AuditTrail /> : null}
      </div>
      {!isAdmin ? (
        <p className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
          <Lock className="h-4 w-4" /> Clinic profile, staff accounts and the audit trail are restricted to administrators.
        </p>
      ) : null}
    </div>
  );
}

function ClinicProfile({ isAdmin }: { isAdmin: boolean }) {
  const toast = useToast();
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [form, setForm] = useState({
    clinic_name: "",
    tagline: "",
    address: "",
    phone: "",
    email: "",
    gstin: "",
    logo_text: "",
    consultation_fee_default: "500",
    slot_minutes: "15",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<ClinicSettings>("/api/settings");
      setSettings(data);
      setForm({
        clinic_name: data.clinic_name ?? "",
        tagline: data.tagline ?? "",
        address: data.address ?? "",
        phone: data.phone ?? "",
        email: data.email ?? "",
        gstin: data.gstin ?? "",
        logo_text: data.logo_text ?? "",
        consultation_fee_default: String(data.consultation_fee_default ?? 500),
        slot_minutes: String(data.slot_minutes ?? 15),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load clinic settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (key: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await api.put<ClinicSettings>("/api/settings", {
        clinic_name: form.clinic_name.trim(),
        tagline: form.tagline.trim() || null,
        address: form.address.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        gstin: form.gstin.trim() || null,
        logo_text: form.logo_text.trim().toUpperCase().slice(0, 4) || null,
        consultation_fee_default: Number(form.consultation_fee_default || 0),
        slot_minutes: Number(form.slot_minutes || 15),
      });
      setSettings(updated);
      toast.success("Clinic profile saved. Slips and receipts now use these details.");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not save clinic settings.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="card p-5">
      <div className="mb-4 flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary-50 text-primary-600">
          <Building2 className="h-4.5 w-4.5" />
        </span>
        <div>
          <h2 className="text-sm font-bold text-navy">Clinic profile</h2>
          <p className="text-[11px] text-slate-500">Shown on printed slips, receipts and the sidebar.</p>
        </div>
      </div>

      {loading ? (
        <LoadingBlock label="Loading clinic profile…" />
      ) : (
        <div className="space-y-3">
          {error ? (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Clinic name *">
              <input className={inputClass} value={form.clinic_name} onChange={(event) => set("clinic_name", event.target.value)} disabled={!isAdmin} required />
            </Field>
            <Field label="Logo initials">
              <input className={inputClass} value={form.logo_text} maxLength={4} onChange={(event) => set("logo_text", event.target.value)} placeholder="MD" disabled={!isAdmin} />
            </Field>
            <Field label="Tagline">
              <input className={inputClass} value={form.tagline} onChange={(event) => set("tagline", event.target.value)} disabled={!isAdmin} />
            </Field>
            <Field label="Phone">
              <input className={inputClass} value={form.phone} onChange={(event) => set("phone", event.target.value)} disabled={!isAdmin} />
            </Field>
            <Field label="Email">
              <input className={inputClass} type="email" value={form.email} onChange={(event) => set("email", event.target.value)} disabled={!isAdmin} />
            </Field>
            <Field label="GSTIN">
              <input className={inputClass} value={form.gstin} onChange={(event) => set("gstin", event.target.value)} disabled={!isAdmin} />
            </Field>
            <Field label="Default consultation fee (₹)">
              <input className={inputClass} type="number" min={0} value={form.consultation_fee_default} onChange={(event) => set("consultation_fee_default", event.target.value)} disabled={!isAdmin} />
            </Field>
            <Field label="Default slot duration (minutes)">
              <select className={selectClass} value={form.slot_minutes} onChange={(event) => set("slot_minutes", event.target.value)} disabled={!isAdmin}>
                {["10", "15", "20", "30", "45", "60"].map((value) => (
                  <option key={value} value={value}>
                    {value} minutes
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Address">
            <textarea className={textareaClass} value={form.address} onChange={(event) => set("address", event.target.value)} disabled={!isAdmin} />
          </Field>

          <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <p className="text-[11px] text-slate-500">{settings?.updated_at ? `Last updated ${formatDateTime(settings.updated_at)}` : "Stored in the clinic database."}</p>
            <button type="submit" className={btnPrimary} disabled={!isAdmin || saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save profile
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

function ChangePassword() {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (next.length < 8) return setError("The new password must be at least 8 characters.");
    if (!/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) return setError("Use both letters and numbers in the new password.");
    if (next !== confirm) return setError("The new passwords do not match.");
    setSaving(true);
    try {
      await api.post("/api/auth/change-password", { current_password: current, new_password: next });
      toast.success("Password updated.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not change the password.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="card p-5">
      <div className="mb-4 flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
          <KeyRound className="h-4.5 w-4.5" />
        </span>
        <div>
          <h2 className="text-sm font-bold text-navy">Change password</h2>
          <p className="text-[11px] text-slate-500">Passwords are stored as salted hashes.</p>
        </div>
      </div>
      <div className="space-y-3">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}
        <Field label="Current password">
          <input className={inputClass} type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required />
        </Field>
        <Field label="New password">
          <input className={inputClass} type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" required />
        </Field>
        <Field label="Confirm new password">
          <input className={inputClass} type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" required />
        </Field>
        <div className="flex justify-end border-t border-slate-200 pt-3">
          <button type="submit" className={btnPrimary} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} Update password
          </button>
        </div>
      </div>
    </form>
  );
}

function StaffAccounts({ currentUser }: { currentUser: User | null }) {
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setUsers(await api.get<User[]>("/api/users"));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load staff accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleActive = async (account: User) => {
    setBusyId(account.id);
    try {
      await api.patch(`/api/users/${account.id}`, { is_active: !account.is_active });
      toast.success(`${account.full_name} ${account.is_active ? "deactivated" : "reactivated"}.`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not update the account.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <UserCog className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-navy">Staff accounts</h2>
            <p className="text-[11px] text-slate-500">Receptionist and administrator access.</p>
          </div>
        </div>
        <button type="button" className={`${btnSecondarySm}`} onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </div>

      {error ? (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : null}

      {loading ? (
        <LoadingBlock label="Loading staff…" />
      ) : (
        <ul className="divide-y divide-slate-100">
          {users.map((account) => (
            <li key={account.id} className="flex items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy">
                  {account.full_name} {currentUser?.id === account.id ? <span className="text-[10px] font-medium text-slate-400">(you)</span> : null}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  @{account.username} · {humanize(account.role)}
                  {account.last_login_at ? ` · last login ${formatDateTime(account.last_login_at)}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <StatusBadge status={account.is_active ? "active" : "inactive"} />
                <button
                  type="button"
                  className={`${btnGhost} ${btnSm}`}
                  onClick={() => void toggleActive(account)}
                  disabled={busyId === account.id || currentUser?.id === account.id}
                >
                  {account.is_active ? "Deactivate" : "Activate"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <NewStaffModal open={open} onClose={() => setOpen(false)} onSaved={async () => {
        setOpen(false);
        await load();
      }} />
    </div>
  );
}

const btnSecondarySm = "inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50";

function NewStaffModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => Promise<void> | void }) {
  const toast = useToast();
  const [form, setForm] = useState({ username: "", full_name: "", password: "", role: "receptionist" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm({ username: "", full_name: "", password: "", role: "receptionist" });
      setError(null);
    }
  }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.username.trim().length < 3) return setError("Username must be at least 3 characters.");
    if (form.password.length < 8) return setError("Password must be at least 8 characters.");
    setSaving(true);
    try {
      await api.post("/api/users", {
        username: form.username.trim().toLowerCase(),
        full_name: form.full_name.trim(),
        password: form.password,
        role: form.role,
      });
      toast.success("Staff account created.");
      await onSaved();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not create the account.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Add staff account" description="The new user can sign in immediately with this password." onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}
        <Field label="Full name *">
          <input className={inputClass} value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} required />
        </Field>
        <Field label="Username *">
          <input className={inputClass} value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} autoComplete="off" required />
        </Field>
        <Field label="Temporary password *">
          <input className={inputClass} type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} autoComplete="new-password" required />
        </Field>
        <Field label="Role *">
          <select className={selectClass} value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
            <option value="receptionist">Receptionist</option>
            <option value="admin">Administrator</option>
          </select>
        </Field>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={saving}>
            <Plus className="h-4 w-4" /> Create account
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AuditTrail() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ items: AuditEntry[]; total: number }>(`/api/audit-logs${buildQuery({ limit: 40 })}`)
      .then((data) => setEntries(data.items))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the audit trail."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="card p-5 lg:col-span-2">
      <div className="mb-4 flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-600">
          <ScrollText className="h-4.5 w-4.5" />
        </span>
        <div>
          <h2 className="text-sm font-bold text-navy">Audit trail</h2>
          <p className="text-[11px] text-slate-500">Most recent {entries.length} recorded actions on patient, billing and staff data.</p>
        </div>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : loading ? (
        <LoadingBlock label="Loading audit entries…" />
      ) : entries.length === 0 ? (
        <EmptyState icon={<CheckCircle2 className="h-6 w-6" />} title="No audit entries yet" description="Actions such as registrations, bills and staff changes are recorded here." />
      ) : (
        <div className="max-h-80 overflow-auto thin-scroll">
          <table className="min-w-full text-sm">
            <thead className={`${tableHead} sticky top-0`}>
              <tr>
                {["When", "User", "Action", "Details"].map((column) => (
                  <th key={column} className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-500">{formatDateTime(entry.created_at)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs font-medium text-navy">{entry.username ?? "system"}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-600">{entry.action}</td>
                  <td className="px-3 py-2 text-[11px] text-slate-600">{entry.details ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
