import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  CreditCard,
  FileBarChart,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Search,
  Settings as SettingsIcon,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { formatDate, initials } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import { useToast } from "./Toast";
import { Modal, Spinner } from "./ui";
import type { DashboardData, GlobalSearchResult } from "../types";

const NAV_SECTIONS = [
  {
    label: "Overview",
    items: [{ to: "/", label: "Dashboard", icon: LayoutDashboard, end: true }],
  },
  {
    label: "Front desk",
    items: [
      { to: "/patients", label: "Patients", icon: Users },
      { to: "/appointments", label: "Appointments", icon: CalendarDays },
      { to: "/queue", label: "Queue", icon: ListOrdered },
    ],
  },
  {
    label: "Clinic",
    items: [
      { to: "/doctors", label: "Doctors", icon: Stethoscope },
      { to: "/billing", label: "Billing", icon: CreditCard },
      { to: "/reports", label: "Reports", icon: FileBarChart },
    ],
  },
  {
    label: "System",
    items: [{ to: "/settings", label: "Settings", icon: SettingsIcon }],
  },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GlobalSearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setProfileOpen(false);
    setNotifOpen(false);
    setResults(null);
    setQuery("");
  }, [location.pathname]);

  const loadDashboard = useCallback(async () => {
    try {
      setDashboard(await api.get<DashboardData>("/api/dashboard"));
    } catch {
      /* dashboard is decorative in the shell */
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
    const timer = window.setInterval(() => void loadDashboard(), 60_000);
    return () => window.clearInterval(timer);
  }, [loadDashboard]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults(null);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api.get<GlobalSearchResult>(
          `/api/settings/search?q=${encodeURIComponent(query.trim())}`
        );
        setResults(data);
      } catch {
        setResults(null);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) setResults(null);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const notifications = [
    dashboard && dashboard.stats.waiting > 0
      ? {
          title: `${dashboard.stats.waiting} patient${dashboard.stats.waiting === 1 ? "" : "s"} waiting`,
          body: "Open the queue to call the next patient.",
          to: "/queue",
        }
      : null,
    dashboard && dashboard.pending_bills > 0
      ? {
          title: `${dashboard.pending_bills} unpaid bill${dashboard.pending_bills === 1 ? "" : "s"}`,
          body: "Collect pending payments from the billing desk.",
          to: "/billing",
        }
      : null,
    dashboard && dashboard.stats.appointments_today > 0
      ? {
          title: `${dashboard.stats.appointments_today} appointments today`,
          body: `Schedule for ${formatDate(dashboard.date)}.`,
          to: "/appointments",
        }
      : null,
  ].filter(Boolean) as { title: string; body: string; to: string }[];

  const sidebar = (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-500 shadow-lg shadow-primary-900/40">
          <HeartPulse className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold tracking-tight">MediDesk</p>
          <p className="truncate text-[11px] text-slate-400">Smart Clinic Reception</p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4 thin-scroll">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              {section.label}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={"end" in item ? Boolean(item.end) : false}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      isActive
                        ? "bg-primary-500 text-white shadow-md shadow-primary-900/30"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`
                  }
                >
                  <item.icon className="h-[18px] w-[18px]" />
                  {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-primary-500 text-xs font-bold">
            {initials(user?.full_name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold">{user?.full_name}</p>
            <p className="truncate text-[10px] uppercase tracking-wide text-slate-400">{user?.role}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block no-print">{sidebar}</aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div className="absolute inset-0 bg-navy/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 animate-fade-in shadow-2xl">
            {sidebar}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute -right-11 top-4 grid h-9 w-9 place-items-center rounded-full bg-white text-navy shadow-lg"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur no-print">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div ref={searchRef} className="relative flex-1 max-w-xl">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search patients, phone, patient ID, bills…"
                aria-label="Global search"
                className="input pl-9"
              />
              {query.trim().length >= 2 ? (
                <div className="absolute left-0 right-0 top-12 z-40 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lift thin-scroll">
                  {searching ? (
                    <div className="flex items-center gap-2 px-3 py-4 text-xs text-slate-500">
                      <Spinner className="h-3.5 w-3.5" /> Searching…
                    </div>
                  ) : results &&
                    results.patients.length + results.appointments.length + results.bills.length + results.doctors.length >
                      0 ? (
                    <div className="space-y-3">
                      {results.patients.length ? (
                        <div>
                          <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Patients</p>
                          {results.patients.map((patient) => (
                            <button
                              key={patient.id}
                              type="button"
                              onClick={() => navigate(`/patients/${patient.id}`)}
                              className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-primary-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-slate-700">{patient.full_name}</span>
                                <span className="block text-[11px] text-slate-500">
                                  {patient.patient_code} · {patient.mobile} · {patient.age}y {patient.gender}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {results.appointments.length ? (
                        <div>
                          <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Appointments</p>
                          {results.appointments.map((appointment) => (
                            <button
                              key={appointment.id}
                              type="button"
                              onClick={() => navigate("/appointments")}
                              className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-primary-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-slate-700">{appointment.patient_name}</span>
                                <span className="block text-[11px] text-slate-500">
                                  {formatDate(appointment.appointment_date)} · {appointment.slot_time} · {appointment.doctor_name}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {results.bills.length ? (
                        <div>
                          <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Bills</p>
                          {results.bills.map((bill) => (
                            <button
                              key={bill.id}
                              type="button"
                              onClick={() => navigate(`/billing?bill=${bill.id}`)}
                              className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-primary-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-slate-700">{bill.bill_number}</span>
                                <span className="block text-[11px] text-slate-500">{bill.patient_name}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="px-3 py-4 text-xs text-slate-500">No matches for “{query.trim()}”.</p>
                  )}
                </div>
              ) : null}
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((open) => !open)}
                  className="relative rounded-lg p-2 text-slate-600 transition hover:bg-slate-100"
                  aria-label="Notifications"
                >
                  <Bell className="h-5 w-5" />
                  {notifications.length ? (
                    <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-rose-500 text-[9px] font-bold text-white">
                      {notifications.length}
                    </span>
                  ) : null}
                </button>
                {notifOpen ? (
                  <div className="absolute right-0 top-12 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-lift">
                    <p className="px-2 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">Notifications</p>
                    {notifications.length ? (
                      notifications.map((item) => (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => navigate(item.to)}
                          className="w-full rounded-lg px-2 py-2 text-left transition hover:bg-primary-50"
                        >
                          <p className="text-sm font-semibold text-slate-700">{item.title}</p>
                          <p className="text-[11px] text-slate-500">{item.body}</p>
                        </button>
                      ))
                    ) : (
                      <p className="px-2 py-4 text-xs text-slate-500">You are all caught up.</p>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 px-2 py-1.5 transition hover:bg-slate-50"
                  aria-label="Account menu"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-500 text-[11px] font-bold text-white">
                    {initials(user?.full_name)}
                  </span>
                  <span className="hidden text-left sm:block">
                    <span className="block max-w-[9rem] truncate text-xs font-semibold text-slate-700">
                      {user?.full_name}
                    </span>
                    <span className="block text-[10px] uppercase tracking-wide text-slate-400">{user?.role}</span>
                  </span>
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                </button>
                {profileOpen ? (
                  <div className="absolute right-0 top-12 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lift">
                    <div className="px-2.5 py-2">
                      <p className="truncate text-sm font-semibold text-slate-700">{user?.full_name}</p>
                      <p className="truncate text-[11px] text-slate-500">@{user?.username}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setPasswordOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
                    >
                      <KeyRound className="h-4 w-4" /> Change password
                    </button>
                    <Link
                      to="/settings"
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
                    >
                      <SettingsIcon className="h-4 w-4" /> Clinic settings
                    </Link>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-rose-600 transition hover:bg-rose-50"
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
          <Outlet context={{ refreshShell: loadDashboard }} />
        </main>
      </div>

      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} onDone={() => toast.success("Password updated")} />
      <button
        type="button"
        onClick={() => navigate("/appointments?new=1")}
        className="fixed bottom-5 right-5 z-30 hidden items-center gap-2 rounded-full bg-primary-500 px-4 py-3 text-sm font-semibold text-white shadow-lift transition hover:bg-primary-600 lg:flex no-print"
      >
        <CalendarDays className="h-4 w-4" /> New appointment
      </button>
      <button
        type="button"
        onClick={() => navigate("/patients?new=1")}
        className="fixed bottom-5 right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-primary-500 text-white shadow-lift lg:hidden no-print"
        aria-label="Register new patient"
      >
        <ClipboardList className="h-5 w-5" />
      </button>
    </div>
  );
}

function ChangePasswordModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    setSaving(true);
    try {
      await api.post("/api/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      onDone();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update password");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Change password" onClose={onClose} size="sm">
      <form id="change-password-form" onSubmit={submit} className="space-y-3">
        <div>
          <span className="label">Current password</span>
          <input
            type="password"
            className="input"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
            autoComplete="current-password"
          />
        </div>
        <div>
          <span className="label">New password</span>
          <input
            type="password"
            className="input"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
          />
          <p className="mt-1 text-[11px] text-slate-500">Minimum 8 characters.</p>
        </div>
        <div>
          <span className="label">Confirm new password</span>
          <input
            type="password"
            className="input"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
          />
        </div>
      </form>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" form="change-password-form" className="btn btn-primary" disabled={saving}>
          {saving ? <Spinner className="h-4 w-4" /> : null} Update password
        </button>
      </div>
    </Modal>
  );
}
