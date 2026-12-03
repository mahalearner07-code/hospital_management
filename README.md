# MediDesk – Smart Clinic Reception Management System

A complete, functional clinic reception platform for a single small-to-medium clinic in India.
Reception staff manage patients, appointments, the live queue, doctors, billing and reports from one dashboard.

**Stack:** React 19 + TypeScript + Tailwind CSS 4 + React Router + Lucide + Recharts · FastAPI + SQLAlchemy 2 + Pydantic v2 · SQLite by default, PostgreSQL via `DATABASE_URL`.

---

## 1. Quick start (local)

```bash
# 1. Backend dependencies
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 2. Frontend dependencies + production bundle
cd frontend && npm install && npm run build && cd ..

# 3. Run (serves the API and the built SPA on one port)
uvicorn main:app --host 0.0.0.0 --port 8000
```

Open <http://localhost:8000>. The database, schema and fictional demo data are created on first start.

### Frontend hot-reload during development

```bash
# terminal 1 – API on :8000
uvicorn main:app --reload --port 8000
# terminal 2 – Vite dev server on :5173, proxies /api to :8000
cd frontend && npm run dev
```

### Demo accounts (seeded, fictional data only)

| Role | Username | Password |
| --- | --- | --- |
| Administrator | `admin` | `Admin@12345` |
| Receptionist | `reception` | `Reception@123` |

Passwords are stored as PBKDF2-SHA256 hashes with per-user salts. **Change these credentials** in Settings → My account before any real use; never run a clinic on the seeded passwords.

---

## 2. Modules

| Module | Capability |
| --- | --- |
| **Authentication** | Session cookie auth (HttpOnly, SameSite=Lax, Secure in production), PBKDF2 hashing, role-based access (`admin`, `receptionist`), idle-expiry, logout, audit logging |
| **Dashboard** | Today's patients, new registrations, appointments, waiting queue, completed consultations, revenue, revenue trend chart, appointment breakdown, doctor availability — all computed from database records |
| **Patients** | Registration with auto patient ID (`MD-YYYY-NNNN`), duplicate-mobile guard, edit, profile with appointment/billing history, search by name/phone/ID, gender filter, sorting, soft deactivate, printable registration slip |
| **Appointments** | Create with patient/doctor/department/date/slot, new vs follow-up, reschedule, cancel, status transitions, doctor-conflict prevention, calendar + daily + weekly views |
| **Queue** | Daily token numbers that reset each day, emergency priority, waiting → called → consulting → completed/cancelled, "call next", printable token slip |
| **Doctors** | Add/edit, specialisation, department, consultation fee, available days, working hours, activate/deactivate |
| **Billing** | Itemised bills (consultation + services), discount, auto totals, payment method (Cash/UPI/Card), payment status, printable receipt, PDF receipt, daily collection summary |
| **Reports** | Registrations, appointments, doctor-wise stats, daily/monthly revenue, payment status; date filters; CSV and PDF export |
| **Settings** | Clinic profile (name, logo, address, contact, registration number), fee defaults, token prefix, account password change, audit log view |

## 3. Database

Tables: `users`, `patients`, `doctors`, `appointments`, `queue_entries`, `bills`, `bill_items`, `payments`, `audit_logs`, `clinic_settings` — with primary keys, foreign keys, indexes, `created_at`/`updated_at` timestamps and uniqueness constraints (patient code, mobile number, one queue token per patient per day, one appointment per doctor/slot).

**PostgreSQL (recommended for production):**

```bash
export DATABASE_URL="postgresql+pg8000://user:password@host:5432/medidesk"
```

The app normalises `postgres://` / `postgresql://` URLs automatically and creates tables on startup.

## 4. Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | SQLite at `data/medidesk.db` | Database connection string |
| `PORT` | `8000` (`3000` in the image) | HTTP port |
| `APP_SECRET` / `SECRET_KEY` | generated per install | Session signing secret — **set a stable value in production** |
| `SESSION_HOURS` | `12` | Session lifetime |
| `COOKIE_SECURE` | auto (`true` when `https`) | Forces the Secure cookie flag |
| `FRONTEND_DIST` | `frontend/dist` | Location of the built SPA |

## 5. Deployment

The included `Dockerfile` is a three-stage Alpine build: Node 26 builds the Vite bundle, Python installs dependencies, and the final `python:3-alpine` image runs `uvicorn` as non-root user `10001` on `$PORT`, serving both the API and the SPA.

```bash
docker build -t medidesk .
docker run -p 3000:3000 -e DATABASE_URL="postgresql+pg8000://..." medidesk
```

Notes for a real clinic rollout:
- Terminate TLS in front of the app so session cookies travel over HTTPS.
- Point `DATABASE_URL` at managed PostgreSQL and schedule automated backups (`pg_dump`).
- Set a fixed `SECRET_KEY` so sessions survive restarts, and change all seeded passwords.
- On container hosting without a persistent disk, the SQLite file lives in the container layer and resets on redeploy — use PostgreSQL for durable records.

## 6. Privacy and security

Designed with Indian healthcare data-protection expectations (DPDP Act 2022) in mind:

- Role-based permissions; patient data requires an authenticated staff session.
- All input validated server-side with Pydantic; SQLAlchemy parameterises every query (no string-built SQL).
- Every create/update/delete and login is written to `audit_logs` with actor, action, entity and timestamp.
- Security headers (CSP, X-Frame-Options, Referrer-Policy, nosniff) on every response.
- Only fictional sample data ships with the app — never enter real patient records in a development environment.
- No secrets are committed; credentials come from environment variables.

## 7. Verification performed

- `npm run build` (TypeScript typecheck + Vite production build) — passing.
- Dependency security scan across Python and npm manifests — 0 findings.
- API checks: `/api/health`, unauthenticated `/api/auth/me` → 401, SPA served at `/`.
- Browser end-to-end: login → dashboard → patient registration (saved as `MD-2026-0019`, confirmation toast, row visible in the register).
