import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  Printer,
  Search,
  UserRound,
  UserX,
} from "lucide-react";
import { api, ApiError, buildQuery } from "../lib/api";
import { formatDate, initials } from "../lib/format";
import { printRegistrationSlip } from "../lib/print";
import { btnGhost, btnPrimary, btnSm, inputClass, selectClass, tableHead } from "../lib/styles";
import { EmptyState, LoadingBlock, Modal, PageHeader, Pagination } from "../components/ui";
import { PatientForm } from "../components/PatientForm";
import { useToast } from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import type { ClinicSettings, Patient, PatientList } from "../types";

export default function Patients() {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [searchParams] = useSearchParams();

  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [debounced, setDebounced] = useState(query);
  const [gender, setGender] = useState("");
  const [sort, setSort] = useState<"recent" | "name" | "oldest">("recent");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PatientList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<ClinicSettings | null>(null);

  const [formOpen, setFormOpen] = useState(searchParams.get("new") === "1");
  const [editing, setEditing] = useState<Patient | null>(null);
  const [deactivating, setDeactivating] = useState<Patient | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [debounced, gender, sort, includeInactive]);

  useEffect(() => {
    api.get<ClinicSettings>("/api/settings").then(setSettings).catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<PatientList>(
        `/api/patients${buildQuery({
          search: debounced || undefined,
          gender: gender || undefined,
          sort,
          page,
          page_size: 12,
          include_inactive: includeInactive ? "true" : undefined,
        })}`
      );
      setData(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load patients.");
    } finally {
      setLoading(false);
    }
  }, [debounced, gender, sort, page, includeInactive]);

  useEffect(() => {
    void load();
  }, [load]);

  const deactivate = async () => {
    if (!deactivating) return;
    setBusy(true);
    try {
      await api.del(`/api/patients/${deactivating.id}`);
      toast.success(`${deactivating.full_name} has been deactivated.`);
      setDeactivating(null);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not deactivate the patient.");
    } finally {
      setBusy(false);
    }
  };

  const patients = data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="Patients"
        subtitle="Register, search and manage patient records for the clinic."
        actions={
          <button
            type="button"
            className={btnPrimary}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Register patient
          </button>
        }
      />

      <div className="card overflow-hidden">
        <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className={`${inputClass} pl-9`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, patient ID, mobile or email"
              aria-label="Search patients"
            />
          </div>
          <select className={selectClass} value={gender} onChange={(event) => setGender(event.target.value)} aria-label="Filter by gender">
            <option value="">All genders</option>
            <option value="Female">Female</option>
            <option value="Male">Male</option>
            <option value="Other">Other</option>
          </select>
          <select className={selectClass} value={sort} onChange={(event) => setSort(event.target.value as "recent" | "name" | "oldest")} aria-label="Sort patients">
            <option value="recent">Newest first</option>
            <option value="name">Name (A–Z)</option>
            <option value="oldest">Oldest first</option>
          </select>
          {isAdmin ? (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 sm:col-span-2 lg:col-span-1">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(event) => setIncludeInactive(event.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary-300"
              />
              Show inactive
            </label>
          ) : null}
        </div>

        {error ? (
          <div className="flex items-start gap-2 border-b border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}

        {loading ? (
          <LoadingBlock label="Loading patients…" />
        ) : patients.length === 0 ? (
          <EmptyState
            icon={<UserRound className="h-6 w-6" />}
            title="No patients found"
            description={debounced ? "Try a different name, patient ID or mobile number." : "Register the first patient to get started."}
            action={
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Register patient
              </button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className={tableHead}>
                  <tr>
                    <th className="px-4 py-2.5">Patient</th>
                    <th className="px-4 py-2.5">Age / Gender</th>
                    <th className="px-4 py-2.5">Mobile</th>
                    <th className="px-4 py-2.5">Registered</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {patients.map((patient) => (
                    <tr key={patient.id} className="transition hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-50 text-xs font-bold text-primary-700">
                            {initials(patient.full_name)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-navy">
                              {patient.full_name}
                              {!patient.is_active ? <span className="ml-2 chip bg-slate-100 text-slate-500">Inactive</span> : null}
                            </p>
                            <p className="text-[11px] text-slate-500">{patient.patient_code}</p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {patient.age} yrs · {patient.gender}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{patient.mobile}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(patient.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Link to={`/patients/${patient.id}`} className={`${btnGhost} ${btnSm}`}>
                            <Eye className="h-3.5 w-3.5" /> View
                          </Link>
                          <button
                            type="button"
                            className={`${btnGhost} ${btnSm}`}
                            onClick={() => {
                              setEditing(patient);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => printRegistrationSlip(patient, settings)}>
                            <Printer className="h-3.5 w-3.5" /> Slip
                          </button>
                          {isAdmin && patient.is_active ? (
                            <button type="button" className={`${btnGhost} ${btnSm} text-rose-600`} onClick={() => setDeactivating(patient)}>
                              <UserX className="h-3.5 w-3.5" /> Deactivate
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data?.page ?? 1} pageSize={data?.page_size ?? 12} total={data?.total ?? 0} onPage={setPage} />
          </>
        )}
      </div>

      <Modal
        open={formOpen}
        title={editing ? `Edit ${editing.full_name}` : "Register new patient"}
        description={editing ? editing.patient_code : "A unique patient ID is generated automatically."}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        size="lg"
      >
        <PatientForm
          patient={editing}
          onCancel={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={(saved) => {
            setFormOpen(false);
            setEditing(null);
            void load();
            if (!editing) printRegistrationSlip(saved, settings);
          }}
        />
      </Modal>

      <Modal
        open={Boolean(deactivating)}
        title="Deactivate patient"
        description="The record is kept for audit purposes and can be restored by an administrator."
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
              <UserX className="h-4 w-4" /> Deactivate
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Deactivate <strong className="text-navy">{deactivating?.full_name}</strong> ({deactivating?.patient_code})? New appointments and queue
          tokens cannot be created for an inactive patient.
        </p>
      </Modal>

      <p className="mt-4 flex items-center gap-1 text-[11px] text-slate-400">
        Patient data is confidential. Access is limited to signed-in clinic staff and every change is written to the audit log.
        <ChevronRight className="h-3 w-3" />
      </p>
    </div>
  );
}
