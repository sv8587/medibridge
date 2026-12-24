# MediBridge

MediBridge is a full-stack hybrid rural healthcare platform connecting **10 km local dispensing stations**, **pharmacist-verified pre-sorted medication packs** (Morning / Afternoon / Night), a **multilingual AI Care Copilot** (English, Hindi, and Gujarati), and the **family and doctor care loop**.

---

## Core Architecture & Roles

MediBridge serves five role-based portals from a single React + Express application:

1. **Patient (`src/components/PatientPortal.tsx`)** — Daily Morning/Afternoon/Night medication schedule, dose logging, local-language text & voice reminders, prescription image/PDF upload with AI OCR extraction, refill requests, side-effect reporting, caregiver consent linking, and the AI Care Copilot.
2. **Pharmacist (`src/components/PharmacistPortal.tsx`)** — Prescription verification queue, medication pack preparation and verification with printable pack labels, refill fulfillment, and station inventory management.
3. **Caregiver (`src/components/CaregiverPortal.tsx`)** — Consent-gated view of linked patients' medication adherence, missed-dose alerts, and refill visibility.
4. **Doctor (`src/components/DoctorPortal.tsx`)** — Clinical adherence summaries, escalated red-flag symptom review queue, side-effect report responses, and patient care notes.
5. **Admin (`src/components/AdminPortal.tsx`)** — Platform overview, dispensing station management (including 10 km coverage coordinates), user activation/roles, inventory oversight, and audit logs.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Recharts, Lucide React
- **Maps:** Google Maps Platform (`@vis.gl/react-google-maps`) for dispensing station locations and 10 km coverage rings (`src/components/StationMap.tsx`)
- **Backend:** Express 4 running via `tsx server.ts` (serves Vite middleware in development and `dist/` in production)
- **Database:** Supabase PostgreSQL via `pg` + Drizzle ORM (`drizzle-orm`, `drizzle-kit`) — with automatic fallback to `SQL_*` Cloud SQL variables only when `DATABASE_URL` is unset
- **Authentication:** Supabase Auth (Google OAuth via `@supabase/supabase-js` in `src/lib/supabase.ts` and server-side JWT verification in `src/lib/supabase-admin.ts` + `src/middleware/auth.ts`) alongside HMAC-SHA256 email/password session tokens for demo and direct logins
- **File Storage:** Private Supabase Storage bucket (`prescriptions`) for uploaded prescription images and PDFs, accessed through server-generated short-lived signed URLs (1-hour TTL)
- **AI:** Server-side `@google/genai` Interactions API (`gemini-helium`, `store: false`) for prescription OCR, multilingual Care Copilot chat, simple medication explanations, and safety-first symptom triage (`src/lib/gemini.ts`)

---

## Project Structure

```text
.
├── .env.example                 # Required environment variable placeholders
├── index.html                   # App entry HTML & metadata
├── metadata.json                # App name, description, and capabilities
├── package.json                 # Dependencies and scripts
├── server.ts                    # Express API server & Vite/static host
├── tsconfig.json                # TypeScript configuration
├── vite.config.ts               # Vite bundler & asset copy config
├── public/
│   └── favicon.ico              # Site favicon
└── src/
    ├── App.tsx                  # Root app router & Maps quota guard
    ├── main.tsx                 # React entry point
    ├── index.css                # Tailwind CSS global stylesheet
    ├── assets/images/           # Local bundled UI and demo imagery
    ├── components/
    │   ├── AdminPortal.tsx      # Admin dashboard
    │   ├── AppShell.tsx         # Role navigation shell
    │   ├── AuthScreen.tsx       # Landing & sign-in screen
    │   ├── CaregiverPortal.tsx  # Family caregiver dashboard
    │   ├── DoctorPortal.tsx     # Physician dashboard
    │   ├── PatientPortal.tsx    # Patient dashboard & Care Copilot UI
    │   ├── PharmacistPortal.tsx # Pharmacist verification & pack UI
    │   └── StationMap.tsx       # Google Maps 10 km station coverage map
    ├── context/
    │   └── AuthContext.tsx      # Supabase Auth & in-memory Bearer token state
    ├── db/
    │   ├── drizzle.config.ts    # Drizzle Kit PostgreSQL configuration
    │   ├── index.ts             # pg pool (DATABASE_URL / SSL) & Drizzle client
    │   └── schema.ts            # 22 PostgreSQL table definitions
    ├── lib/
    │   ├── gemini.ts            # Server-side Gemini API helpers
    │   ├── i18n.ts              # English, Hindi, and Gujarati strings
    │   ├── security.ts          # Password hashing, tokens, haversine, red flags
    │   ├── supabase-admin.ts    # Server-only Supabase Auth & private Storage helpers
    │   ├── supabase.ts          # Client-side Supabase Auth helper
    │   └── types.ts             # Shared TypeScript interfaces
    ├── middleware/
    │   └── auth.ts              # Bearer token verification & RBAC middleware
    └── server/
        └── seedData.ts          # Idempotent demo dataset seeder
```

---

## Supabase Setup & Environment Variables

Configure these secrets in the AI Studio **Secrets** panel (or `.env` locally — never commit `.env` or real keys):

| Variable | Side | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Server / CLI | Supabase PostgreSQL URI (**Connect → Session pooler**, IPv4-compatible, SSL required) |
| `SUPABASE_URL` | Server | Supabase project URL (**Project Settings → API**) |
| `VITE_SUPABASE_URL` | Client | Same Supabase project URL for browser Auth |
| `SUPABASE_ANON_KEY` | Server | Supabase anon / publishable key |
| `VITE_SUPABASE_ANON_KEY` | Client | Same Supabase anon / publishable key for browser Auth |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Private service role key for Auth verification & private Storage bucket access |
| `SUPABASE_STORAGE_BUCKET` | Server | Private Storage bucket name for prescriptions (defaults to `prescriptions`) |
| `GEMINI_API_KEY` | Server | Gemini API key for OCR, Care Copilot, medication explanations, and symptom triage |
| `VITE_GOOGLE_MAPS_API_KEY` | Client | Google Maps Platform browser JavaScript API key |
| `APP_URL` | Server | Hosted application URL |
| `PORT` | Server (optional) | HTTP server port (defaults to `3000`) |

### One-Time Supabase Dashboard Setup

1. **Database:** Copy the **Session pooler** PostgreSQL URI into `DATABASE_URL` (URL-encode special characters in the password), then push the 22-table Drizzle schema:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
2. **Authentication (Google Sign-In):** In Supabase → **Authentication → Providers → Google**, enable Google and add your app URL to **Authentication → URL Configuration → Redirect URLs**.
3. **Storage (Prescriptions):** In Supabase → **Storage**, create a **private** bucket named `prescriptions` (or match `SUPABASE_STORAGE_BUCKET`). Do not make it public — the server generates 1-hour signed URLs only for authorized viewers.
4. **Seed Demo Data (Optional):** Call `POST /api/auth/demo-seed` once to populate demo stations, users, prescriptions, schedules, and packs.
5. **Verify Live Status:** Check `GET /api/health` — it returns non-secret booleans showing whether `databaseProvider` is `supabase_postgres`, `supabaseAuthConfigured`, and `supabaseStorageConfigured`.

---

## Database Schema (22 tables)

Defined in `src/db/schema.ts`:

`users`, `dispensing_stations`, `patient_profiles`, `caregiver_links`, `doctor_profiles`, `pharmacist_profiles`, `prescriptions`, `prescription_medications`, `pharmacist_verifications`, `medication_schedules`, `medication_packs`, `pack_items`, `dose_reminders`, `dose_adherence_logs`, `refill_records`, `side_effect_reports`, `symptom_escalations`, `notifications`, `doctor_notes`, `station_inventory`, `audit_logs`, `ai_chat_messages`.

---

## Scripts

```bash
npm run dev      # Start Express + Vite dev server on port 3000 (tsx server.ts)
npm run build    # Build production frontend bundle to dist/
npm run start    # Start Express server (set NODE_ENV=production to serve dist/)
npm run lint     # Type-check with tsc --noEmit
npm run clean    # Remove dist/ and server.js
```

---

## API Endpoint Groups

All routes are served from `server.ts` under `/api/*`:

- **Health & Seed:** `GET /api/health`, `POST /api/auth/demo-seed`
- **Auth & Profile:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/profile`
- **Stations:** `GET /api/stations`, `POST /api/stations`, `PATCH /api/stations/:id`
- **Patient & Adherence:** `GET /api/patient/dashboard`, `POST /api/doses/log`, `PATCH /api/reminders/:id`, `POST /api/reminders/:id/ack`
- **Prescriptions & Verification:** `GET /api/prescriptions`, `POST /api/prescriptions/upload`, `POST /api/prescriptions/:id/extract`, `PATCH /api/prescriptions/:id/medications`, `POST /api/prescriptions/:id/submit`, `POST /api/pharmacist/prescriptions/:id/verify`
- **Packs, Refills & Inventory:** `GET /api/packs`, `PATCH /api/packs/:id`, `GET /api/refills`, `POST /api/refills/:id/request`, `PATCH /api/refills/:id`, `GET /api/inventory`, `POST /api/inventory`, `PATCH /api/inventory/:id`
- **Caregiver Loop:** `POST /api/caregiver-links`, `PATCH /api/caregiver-links/:id`, `GET /api/caregiver/dashboard`
- **AI Care Copilot:** `GET /api/ai/history`, `POST /api/ai/chat`, `POST /api/ai/explain-medication`
- **Side Effects & Doctor Loop:** `GET /api/side-effects`, `POST /api/side-effects`, `GET /api/doctor/dashboard`, `POST /api/doctor/escalations/:id/respond`, `POST /api/doctor/reports/:id/respond`, `POST /api/doctor/notes`
- **Notifications & Admin:** `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`, `GET /api/admin/overview`, `PATCH /api/admin/users/:id`

---

## Demo Accounts

Demo records are seeded idempotently via `POST /api/auth/demo-seed` (shared password: `DemoCare2026!`):

| Role | Email |
| --- | --- |
| Patient | `meera.patel@demo.medibridge` |
| Patient | `ramesh.solanki@demo.medibridge` |
| Patient | `savita.desai@demo.medibridge` |
| Pharmacist | `kiran.pharmacist@demo.medibridge` |
| Caregiver | `anita.family@demo.medibridge` |
| Doctor | `dr.priya@demo.medibridge` |
| Admin | `admin@demo.medibridge` |
