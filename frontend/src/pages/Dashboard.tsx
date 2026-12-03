import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  IndianRupee,
  ListOrdered,
  Plus,
  Stethoscope,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import { formatDate, formatTime, humanize, inr, initials } from "../lib/format";
import { EmptyState, LoadingBlock, PageHeader, StatCard, StatusBadge } from "../components/ui";
import { useToast } from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import type { DashboardData } from "../types";

const PIE_COLORS = ["#1768C4", "#38BDF8", "#10B981", "#F59E0B", "#EF4444"];

export default function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const result = await api.get<DashboardData>("/api/dashboard");
      setData(result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load dashboard");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="card">
        <LoadingBlock label="Loading today's clinic snapshot…" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="card">
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title="Dashboard unavailable"
          description="We could not load clinic statistics. Please retry."
          action={
            <button type="button" className="btn btn-primary" onClick={() => void load()}>
              Retry
            </button>
          }
        />
      </div>
    );
  }

  const { stats } = data;
  const greeting = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting}, ${user?.full_name?.split(" ")[0] ?? "there"}`}
        subtitle={`Front desk overview for ${formatDate(data.date)}`}
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => navigate("/patients?new=1")}>
              <UserPlus className="h-4 w-4" /> Register patient
            </button>
            <button type="button" className="btn btn-primary" onClick={() => navigate("/appointments?new=1")}>
              <Plus className="h-4 w-4" /> New appointment
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Patients today" value={stats.patients_today} icon={<Users className="h-5 w-5" />} hint={`${stats.total_patients} registered in total`} />
        <StatCard label="New registrations" value={stats.new_registrations} tone="indigo" icon={<UserPlus className="h-5 w-5" />} hint="Added today" />
        <StatCard label="Appointments" value={stats.appointments_today} tone="primary" icon={<CalendarDays className="h-5 w-5" />} hint="Scheduled today" />
        <StatCard label="Waiting" value={stats.waiting} tone="amber" icon={<Clock className="h-5 w-5" />} hint={`${stats.consulting} in consultation`} />
        <StatCard label="Completed" value={stats.completed} tone="emerald" icon={<CheckCircle2 className="h-5 w-5" />} hint="Consultations finished" />
        <StatCard label="Revenue today" value={inr(stats.revenue_today)} tone="emerald" icon={<IndianRupee className="h-5 w-5" />} hint={`${inr(stats.pending_amount)} pending`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-navy">Revenue — last 7 days</h2>
              <p className="text-[11px] text-slate-500">Payments collected per day (₹)</p>
            </div>
            <Link to="/reports" className="text-xs font-semibold text-primary-600 hover:text-primary-700">
              Full reports →
            </Link>
          </div>
          <div className="h-64 px-2 py-4">
            {data.revenue_week.some((point) => point.revenue > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.revenue_week} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1768C4" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#1768C4" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} width={56} tickFormatter={(value) => `₹${value}`} />
                  <Tooltip
                    formatter={(value) => [inr(Number(value)), "Collected"] as [string, string]}
                    contentStyle={{ borderRadius: 12, border: "1px solid #E2E8F0", fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="#1768C4" strokeWidth={2.5} fill="url(#revenueFill)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState icon={<Wallet className="h-5 w-5" />} title="No payments recorded yet" description="Collected payments for the past week will appear here." />
            )}
          </div>
        </div>

        <div className="card">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-bold text-navy">Appointment mix</h2>
            <p className="text-[11px] text-slate-500">Today's status distribution</p>
          </div>
          <div className="h-64 px-2 py-3">
            {data.appointment_status.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.appointment_status} dataKey="count" nameKey="status" innerRadius={52} outerRadius={80} paddingAngle={3}>
                    {data.appointment_status.map((entry, index) => (
                      <Cell key={entry.status} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, name) => [Number(value), humanize(String(name))] as [number, string]}
                    contentStyle={{ borderRadius: 12, border: "1px solid #E2E8F0", fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState icon={<CalendarClock className="h-5 w-5" />} title="No appointments today" description="Book a slot to see the status mix." />
            )}
          </div>
          <div className="flex flex-wrap gap-2 px-5 pb-4">
            {data.appointment_status.map((entry, index) => (
              <span key={entry.status} className="chip bg-slate-100 text-slate-600">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }} />
                {humanize(entry.status)} · {entry.count}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-bold text-navy">Today's appointments</h2>
            <Link to="/appointments" className="text-xs font-semibold text-primary-600 hover:text-primary-700">
              View all →
            </Link>
          </div>
          {data.appointments_today.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead className="table-head">
                  <tr>
                    <th className="px-4 py-2.5">Time</th>
                    <th className="px-4 py-2.5">Patient</th>
                    <th className="px-4 py-2.5">Doctor</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Token</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.appointments_today.slice(0, 6).map((appointment) => (
                    <tr key={appointment.id} className="transition hover:bg-slate-50/70">
                      <td className="table-cell font-semibold text-navy">{formatTime(appointment.slot_time)}</td>
                      <td className="table-cell">
                        <Link to={`/patients/${appointment.patient_id}`} className="font-medium text-slate-700 hover:text-primary-600">
                          {appointment.patient_name}
                        </Link>
                        <span className="block text-[11px] text-slate-400">{appointment.patient_code}</span>
                      </td>
                      <td className="table-cell">
                        {appointment.doctor_name}
                        <span className="block text-[11px] text-slate-400">{appointment.department}</span>
                      </td>
                      <td className="table-cell">
                        <StatusBadge status={appointment.status} />
                      </td>
                      <td className="table-cell">
                        {appointment.queue_token ? (
                          <span className="font-semibold text-primary-600">#{appointment.queue_token}</span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<CalendarDays className="h-5 w-5" />}
              title="No appointments scheduled today"
              description="Create an appointment to fill today's schedule."
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate("/appointments?new=1")}>
                  <Plus className="h-3.5 w-3.5" /> New appointment
                </button>
              }
            />
          )}
        </div>

        <div className="card">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-bold text-navy">Waiting queue</h2>
            <Link to="/queue" className="text-xs font-semibold text-primary-600 hover:text-primary-700">
              Manage →
            </Link>
          </div>
          {data.queue.length ? (
            <ul className="divide-y divide-slate-100">
              {data.queue.slice(0, 6).map((entry) => (
                <li key={entry.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-50 text-sm font-bold text-primary-700">
                    {entry.token_no}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-700">{entry.patient_name}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {entry.doctor_name ?? "Any doctor"} · {entry.waiting_minutes ?? 0} min wait
                    </p>
                  </div>
                  <StatusBadge status={entry.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<ListOrdered className="h-5 w-5" />} title="Queue is empty" description="Checked-in patients will line up here." />
          )}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-bold text-navy">Recent registrations</h2>
            <Link to="/patients" className="text-xs font-semibold text-primary-600 hover:text-primary-700">
              All patients →
            </Link>
          </div>
          {data.recent_registrations.length ? (
            <ul className="divide-y divide-slate-100">
              {data.recent_registrations.slice(0, 5).map((patient) => (
                <li key={patient.id}>
                  <Link to={`/patients/${patient.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-slate-50/70">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-navy-soft text-[11px] font-bold text-navy">
                      {initials(patient.full_name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-700">{patient.full_name}</p>
                      <p className="truncate text-[11px] text-slate-500">
                        {patient.patient_code} · {patient.mobile}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-300" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<Users className="h-5 w-5" />} title="No patients registered yet" />
          )}
        </div>

        <div className="card xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-bold text-navy">Doctor availability today</h2>
            <Link to="/doctors" className="text-xs font-semibold text-primary-600 hover:text-primary-700">
              Manage doctors →
            </Link>
          </div>
          {data.doctor_availability.length ? (
            <ul className="divide-y divide-slate-100">
              {data.doctor_availability.map((doctor) => (
                <li key={doctor.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600">
                    <Stethoscope className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-700">{doctor.name}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {doctor.department} · {doctor.hours}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500">{doctor.appointments_today} appts</span>
                  <span
                    className={`chip ${
                      doctor.available_today
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                        : "bg-slate-100 text-slate-500 ring-1 ring-slate-200"
                    }`}
                  >
                    {doctor.available_today ? "Available today" : "Off today"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<Stethoscope className="h-5 w-5" />} title="No doctors added" description="Add doctors to build the roster." />
          )}
        </div>
      </div>
    </div>
  );
}
