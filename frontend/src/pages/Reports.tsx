import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CalendarRange,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Stethoscope,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, ApiError, buildQuery, downloadFile } from "../lib/api";
import { addDays, formatDate, humanize, inr, todayISO } from "../lib/format";
import { downloadTablePdf } from "../lib/print";
import { btnGhost, btnPrimary, btnSecondary, inputClass, tableHead } from "../lib/styles";
import { EmptyState, LoadingBlock, PageHeader, StatCard } from "../components/ui";
import { useToast } from "../components/Toast";
import type { AppointmentReport, DoctorReport, PatientReport, PaymentReport, RevenueReport } from "../types";

type Tab = "registrations" | "appointments" | "doctors" | "revenue" | "payments";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "registrations", label: "Registrations", icon: <Users className="h-4 w-4" /> },
  { id: "appointments", label: "Appointments", icon: <CalendarRange className="h-4 w-4" /> },
  { id: "doctors", label: "Doctors", icon: <Stethoscope className="h-4 w-4" /> },
  { id: "revenue", label: "Revenue", icon: <IndianRupee className="h-4 w-4" /> },
  { id: "payments", label: "Payments", icon: <BarChart3 className="h-4 w-4" /> },
];

const PIE_COLORS = ["#1768C4", "#102C50", "#2E8FE0", "#6BA9E8", "#9CC7F0", "#0F766E", "#C2410C"];

function presetRange(preset: "today" | "week" | "month" | "quarter") {
  const today = todayISO();
  if (preset === "today") return { from: today, to: today };
  if (preset === "week") return { from: addDays(today, -6), to: today };
  if (preset === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: addDays(today, -89), to: today };
}

export default function Reports() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("registrations");
  const initial = presetRange("week");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [registrations, setRegistrations] = useState<PatientReport | null>(null);
  const [appointments, setAppointments] = useState<AppointmentReport | null>(null);
  const [doctors, setDoctors] = useState<DoctorReport | null>(null);
  const [revenue, setRevenue] = useState<RevenueReport | null>(null);
  const [payments, setPayments] = useState<PaymentReport | null>(null);

  const query = useMemo(() => buildQuery({ from, to }), [from, to]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === "registrations") setRegistrations(await api.get<PatientReport>(`/api/reports/registrations${query}`));
      if (tab === "appointments") setAppointments(await api.get<AppointmentReport>(`/api/reports/appointments${query}`));
      if (tab === "doctors") setDoctors(await api.get<DoctorReport>(`/api/reports/doctors${query}`));
      if (tab === "revenue") setRevenue(await api.get<RevenueReport>(`/api/reports/revenue${query}`));
      if (tab === "payments") setPayments(await api.get<PaymentReport>(`/api/reports/payments${query}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load the report.");
    } finally {
      setLoading(false);
    }
  }, [tab, query]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyPreset = (preset: "today" | "week" | "month" | "quarter") => {
    const range = presetRange(preset);
    setFrom(range.from);
    setTo(range.to);
  };

  const exportCsv = async () => {
    const reportMap: Record<Tab, string> = {
      registrations: "patients",
      appointments: "appointments",
      doctors: "doctors",
      revenue: "revenue",
      payments: "payments",
    };
    try {
      await downloadFile(`/api/reports/export${buildQuery({ report: reportMap[tab], from, to })}`, `medidesk-${tab}-${from}-to-${to}.csv`);
      toast.success("CSV report downloaded.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not export the report.");
    }
  };

  const exportPdf = () => {
    try {
      if (tab === "registrations" && registrations) {
        downloadTablePdf({
          title: "Daily patient registrations",
          subtitle: `${formatDate(from)} to ${formatDate(to)} · Total ${registrations.total}`,
          columns: ["Date", "Registrations"],
          rows: registrations.daily.map((row) => [formatDate(row.date), row.count]),
          filename: `registrations-${from}-${to}.pdf`,
        });
      } else if (tab === "appointments" && appointments) {
        downloadTablePdf({
          title: "Appointment statistics",
          subtitle: `${formatDate(from)} to ${formatDate(to)} · Total ${appointments.total}`,
          columns: ["Date", "Appointments"],
          rows: appointments.daily.map((row) => [formatDate(row.date), row.total, row.completed, row.cancelled]),
          filename: `appointments-${from}-${to}.pdf`,
        });
      } else if (tab === "doctors" && doctors) {
        downloadTablePdf({
          title: "Doctor-wise patient statistics",
          subtitle: `${formatDate(from)} to ${formatDate(to)}`,
          columns: ["Doctor", "Department", "Appointments", "Completed", "Revenue"],
          rows: doctors.items.map((row) => [row.doctor_name, row.department, row.appointments, row.completed, inr(row.revenue)]),
          filename: `doctors-${from}-${to}.pdf`,
        });
      } else if (tab === "revenue" && revenue) {
        downloadTablePdf({
          title: "Revenue report",
          subtitle: `${formatDate(from)} to ${formatDate(to)} · Collected ${inr(revenue.totals.collected)}`,
          columns: ["Period", "Billed", "Collected"],
          rows: revenue.series.map((row) => [row.period, inr(row.billed), inr(row.collected)]),
          filename: `revenue-${from}-${to}.pdf`,
        });
      } else if (tab === "payments" && payments) {
        downloadTablePdf({
          title: "Payment status report",
          subtitle: `${formatDate(from)} to ${formatDate(to)}`,
          columns: ["Group", "Method / status", "Count", "Amount"],
          rows: [
            ...payments.by_method.map((row) => ["Method", humanize(row.method), row.count, inr(row.amount)]),
            ...payments.by_status.map((row) => ["Status", humanize(row.status), row.count, inr(row.amount)]),
          ],
          filename: `payments-${from}-${to}.pdf`,
        });
      }
      toast.success("PDF report downloaded.");
    } catch {
      toast.error("Could not generate the PDF report.");
    }
  };

  return (
    <div>
      <PageHeader
        title="Reports & analytics"
        subtitle="Registration, appointment, doctor and revenue insights with CSV and PDF export."
        actions={
          <>
            <button type="button" className={btnSecondary} onClick={() => void exportCsv()}>
              <FileSpreadsheet className="h-4 w-4" /> Export CSV
            </button>
            <button type="button" className={btnPrimary} onClick={exportPdf}>
              <Download className="h-4 w-4" /> Export PDF
            </button>
          </>
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div>
          <span className="label">From</span>
          <input className={inputClass} type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} aria-label="Report start date" />
        </div>
        <div>
          <span className="label">To</span>
          <input className={inputClass} type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} aria-label="Report end date" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={`${btnGhost} text-xs`} onClick={() => applyPreset("today")}>
            Today
          </button>
          <button type="button" className={`${btnGhost} text-xs`} onClick={() => applyPreset("week")}>
            Last 7 days
          </button>
          <button type="button" className={`${btnGhost} text-xs`} onClick={() => applyPreset("month")}>
            This month
          </button>
          <button type="button" className={`${btnGhost} text-xs`} onClick={() => applyPreset("quarter")}>
            Last 90 days
          </button>
        </div>
        <p className="ml-auto text-[11px] text-slate-500">
          {formatDate(from)} → {formatDate(to)}
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              tab === item.id ? "bg-primary text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : null}

      {loading ? (
        <div className="card">
          <LoadingBlock label="Building report…" />
        </div>
      ) : (
        <div className="space-y-4">
          {tab === "registrations" && registrations ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label="New registrations" value={registrations.total} icon={<Users className="h-5 w-5" />} tone="primary" />
                <StatCard label="Days in range" value={registrations.daily.length} icon={<CalendarRange className="h-5 w-5" />} tone="indigo" />
                <StatCard
                  label="Average per day"
                  value={registrations.daily.length ? (registrations.total / registrations.daily.length).toFixed(1) : "0"}
                  icon={<TrendingUp className="h-5 w-5" />}
                  tone="emerald"
                />
              </div>
              <ChartCard title="Daily patient registrations">
                {registrations.daily.length === 0 ? (
                  <EmptyState title="No registrations in this range" description="Adjust the date range to see registrations." />
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={registrations.daily.map((row) => ({ ...row, label: formatDate(row.date) }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
                      <Bar dataKey="count" name="Registrations" fill="#1768C4" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </ChartCard>
              <DataTable
                columns={["Date", "Registrations"]}
                rows={registrations.daily.map((row) => [formatDate(row.date), row.count])}
              />
            </>
          ) : null}

          {tab === "appointments" && appointments ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label="Total appointments" value={appointments.total} icon={<CalendarRange className="h-5 w-5" />} tone="primary" />
                <StatCard label="Status groups" value={appointments.by_status.length} icon={<BarChart3 className="h-5 w-5" />} tone="indigo" />
                <StatCard label="Departments" value={appointments.by_department.length} icon={<Stethoscope className="h-5 w-5" />} tone="emerald" />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard title="Appointments over time">
                  {appointments.daily.length === 0 ? (
                    <EmptyState title="No appointments" description="No appointments were booked in this range." />
                  ) : (
                    <ResponsiveContainer width="100%" height={260}>
                      <LineChart data={appointments.daily.map((row) => ({ ...row, label: formatDate(row.date) }))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                        <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
                        <Line type="monotone" dataKey="count" name="Appointments" stroke="#1768C4" strokeWidth={2.5} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>
                <ChartCard title="By status">
                  {appointments.by_status.length === 0 ? (
                    <EmptyState title="No data" description="Status breakdown will appear here." />
                  ) : (
                    <ResponsiveContainer width="100%" height={260}>
                      <PieChart>
                        <Pie data={appointments.by_status.map((row) => ({ name: humanize(row.status), value: row.count }))} dataKey="value" nameKey="name" innerRadius={50} outerRadius={88} paddingAngle={3}>
                          {appointments.by_status.map((row, index) => (
                            <Cell key={row.status} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
                        <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>
              </div>
              <DataTable columns={["Department", "Appointments"]} rows={appointments.by_department.map((row) => [row.department, row.count])} />
            </>
          ) : null}

          {tab === "doctors" && doctors ? (
            <>
              <ChartCard title="Doctor-wise appointments">
                {doctors.items.length === 0 ? (
                  <EmptyState title="No doctor activity" description="Bookings in this range will be summarised per doctor." />
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={doctors.items.map((row) => ({ name: row.doctor_name.replace(/^Dr\.?\s*/i, ""), appointments: row.appointments, completed: row.completed }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="appointments" name="Appointments" fill="#1768C4" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="completed" name="Completed" fill="#2E8FE0" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </ChartCard>
              <DataTable
                columns={["Doctor", "Department", "Specialisation", "Appointments", "Completed", "Revenue"]}
                rows={doctors.items.map((row) => [row.doctor_name, row.department, row.specialization, row.appointments, row.completed, inr(row.revenue)])}
              />
            </>
          ) : null}

          {tab === "revenue" && revenue ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label="Billed" value={inr(revenue.totals.billed)} icon={<IndianRupee className="h-5 w-5" />} tone="primary" />
                <StatCard label="Collected" value={inr(revenue.totals.collected)} icon={<TrendingUp className="h-5 w-5" />} tone="emerald" />
                <StatCard label="Outstanding" value={inr(revenue.totals.pending ?? 0)} icon={<AlertCircle className="h-5 w-5" />} tone="amber" />
              </div>
              <ChartCard title="Billed vs collected">
                {revenue.series.length === 0 ? (
                  <EmptyState title="No revenue recorded" description="Bills raised in this range will appear here." />
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={revenue.series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${Math.round(Number(value) / 1000)}k`} />
                      <Tooltip formatter={(value) => inr(Number(value))} contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="billed" name="Billed" fill="#102C50" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="collected" name="Collected" fill="#1768C4" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </ChartCard>
              <DataTable columns={["Period", "Billed", "Collected"]} rows={revenue.series.map((row) => [row.period, inr(row.billed), inr(row.collected)])} />
            </>
          ) : null}

          {tab === "payments" && payments ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartCard title="Collections by method">
                {payments.by_method.length === 0 ? (
                  <EmptyState title="No payments" description="Payments recorded in this range will appear here." />
                ) : (
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie data={payments.by_method.map((row) => ({ name: humanize(row.method), value: row.amount }))} dataKey="value" nameKey="name" innerRadius={50} outerRadius={88} paddingAngle={3}>
                        {payments.by_method.map((row, index) => (
                          <Cell key={row.method} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => inr(Number(value))} contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </ChartCard>
              <ChartCard title="Payment status">
                <DataTable columns={["Status", "Bills", "Amount"]} rows={payments.by_status.map((row) => [humanize(row.status), row.count, inr(row.amount)])} />
              </ChartCard>
              <div className="lg:col-span-2">
                <DataTable columns={["Method", "Payments", "Amount"]} rows={payments.by_method.map((row) => [humanize(row.method), row.count, inr(row.amount)])} />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-4">
      <h2 className="mb-3 text-sm font-bold text-navy">{title}</h2>
      {children}
    </div>
  );
}

function DataTable({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  if (rows.length === 0) {
    return <EmptyState title="Nothing to show" description="No records matched this report and date range." />;
  }
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className={tableHead}>
            <tr>
              {columns.map((column) => (
                <th key={column} className="whitespace-nowrap px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, index) => (
              <tr key={index} className="hover:bg-slate-50/70">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className={`whitespace-nowrap px-4 py-2.5 ${cellIndex === 0 ? "font-medium text-navy" : "text-slate-600"}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
