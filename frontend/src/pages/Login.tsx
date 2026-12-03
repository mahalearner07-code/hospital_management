import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  CalendarCheck,
  ClipboardList,
  HeartPulse,
  Lock,
  ShieldCheck,
  Stethoscope,
  User,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/Toast";
import { Spinner } from "../components/ui";

const HIGHLIGHTS = [
  { icon: ClipboardList, title: "Front-desk in one screen", body: "Register patients, book slots and print tokens without leaving the desk." },
  { icon: CalendarCheck, title: "Conflict-free scheduling", body: "Doctor-wise slot locking prevents double bookings automatically." },
  { icon: ShieldCheck, title: "Audited & role-based", body: "Every action is logged. Admin-only controls protect sensitive records." },
];

export default function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectTo = (location.state as { from?: string } | null)?.from || "/";

  useEffect(() => {
    if (!loading && user) navigate(redirectTo, { replace: true });
  }, [loading, user, navigate, redirectTo]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await login(username.trim(), password);
      toast.success(`Welcome back, ${signedIn.full_name.split(" ")[0]}`);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to sign in";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas">
        <Spinner className="h-6 w-6 text-primary-500" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy px-10 py-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-primary-500/30 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-primary-400/20 blur-3xl"
          aria-hidden
        />

        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary-500 shadow-lg shadow-primary-900/50">
              <HeartPulse className="h-6 w-6" />
            </span>
            <div>
              <p className="text-lg font-extrabold tracking-tight">MediDesk</p>
              <p className="text-xs text-slate-400">Smart Clinic Reception Management</p>
            </div>
          </div>

          <h1 className="mt-14 max-w-md text-4xl font-extrabold leading-tight tracking-tight">
            Every patient, appointment and rupee — handled at one desk.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
            Built for Indian clinics: token queues, doctor-wise slots, UPI/cash billing and daily
            collections that reconcile themselves.
          </p>

          <div className="mt-10 space-y-5">
            {HIGHLIGHTS.map((item) => (
              <div key={item.title} className="flex gap-3">
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/10">
                  <item.icon className="h-[18px] w-[18px] text-primary-300" />
                </span>
                <div>
                  <p className="text-sm font-semibold">{item.title}</p>
                  <p className="text-xs leading-relaxed text-slate-400">{item.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-[11px] text-slate-500">
          Sample data only — no real patient information is used in this deployment.
        </p>
      </div>

      <div className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-500 text-white">
              <HeartPulse className="h-5 w-5" />
            </span>
            <div>
              <p className="text-base font-extrabold tracking-tight text-navy">MediDesk</p>
              <p className="text-[11px] text-slate-500">Smart Clinic Reception</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-navy">Reception sign in</h2>
          <p className="mt-1 text-sm text-slate-500">
            Use your clinic account to open the front desk.
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
            {error ? (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {error}
              </div>
            ) : null}

            <div>
              <label className="label" htmlFor="username">
                Username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="username"
                  className="input pl-9"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="reception"
                  autoComplete="username"
                  required
                  autoFocus
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="password">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  className="input pl-9"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : <Stethoscope className="h-4 w-4" />}
              {submitting ? "Signing in…" : "Sign in to MediDesk"}
            </button>
          </form>

          <div className="mt-6 rounded-xl border border-primary-100 bg-primary-50/70 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary-700">Demo accounts</p>
            <p className="mt-1.5 text-xs text-slate-600">
              Receptionist — <code className="rounded bg-white px-1 py-0.5 font-semibold">reception</code> /{" "}
              <code className="rounded bg-white px-1 py-0.5 font-semibold">Recept@12345</code>
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Administrator — <code className="rounded bg-white px-1 py-0.5 font-semibold">admin</code> /{" "}
              <code className="rounded bg-white px-1 py-0.5 font-semibold">Admin@12345</code>
            </p>
            <p className="mt-2 text-[11px] text-slate-500">
              Change these from Settings after first sign-in in a real deployment.
            </p>
          </div>

          <p className="mt-6 text-center text-[11px] text-slate-400">
            Sessions are HttpOnly cookies. All access is audit-logged.
          </p>
        </div>
      </div>
    </div>
  );
}
