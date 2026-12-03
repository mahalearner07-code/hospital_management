import { useEffect, useRef, useState } from "react";
import { Search, UserRound, X } from "lucide-react";
import { api, buildQuery } from "../lib/api";
import { inputClass } from "../lib/styles";
import type { Patient, PatientList } from "../types";

export function PatientPicker({
  value,
  onChange,
  placeholder = "Search by name, patient ID or mobile",
}: {
  value: Patient | null;
  onChange: (patient: Patient | null) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Patient[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    window.clearTimeout(timer.current);
    setLoading(true);
    setError(null);
    timer.current = window.setTimeout(() => {
      api
        .get<PatientList>(`/api/patients${buildQuery({ search: query.trim(), page_size: 6 })}`)
        .then((data) => {
          setResults(data.items);
          setOpen(true);
        })
        .catch(() => {
          setResults([]);
          setError("Search failed. Check the connection.");
        })
        .finally(() => setLoading(false));
    }, 250);
    return () => window.clearTimeout(timer.current);
  }, [query]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-primary-200 bg-primary-50 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-primary-600">
            <UserRound className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-navy">{value.full_name}</p>
            <p className="truncate text-[11px] text-slate-500">
              {value.patient_code} · {value.age} yrs · {value.gender} · {value.mobile}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onChange(null);
            setQuery("");
            setResults([]);
            setOpen(false);
          }}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-white hover:text-slate-700"
          aria-label="Change patient"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className={`${inputClass} pl-9`}
          value={query}
          placeholder={placeholder}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setOpen(true)}
        />
      </div>
      {error ? <p className="mt-1 text-[11px] text-rose-600">{error}</p> : null}
      {open && query.trim().length >= 2 ? (
        <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lift thin-scroll">
          {loading ? (
            <p className="px-3 py-3 text-xs text-slate-500">Searching…</p>
          ) : results.length ? (
            results.map((patient) => (
              <button
                key={patient.id}
                type="button"
                onClick={() => {
                  onChange(patient);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left transition last:border-0 hover:bg-primary-50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-navy">{patient.full_name}</span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {patient.patient_code} · {patient.mobile}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] text-slate-400">
                  {patient.age} / {patient.gender}
                </span>
              </button>
            ))
          ) : (
            <p className="px-3 py-3 text-xs text-slate-500">No matching patient. Register a new one first.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
