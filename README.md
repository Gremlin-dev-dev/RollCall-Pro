# RollCall Pro

A university attendance management system. Class representatives open attendance sessions, students check in with a QR code or PIN from inside the allowed area, and administrators oversee the whole platform.

## Features

**Platform administrator**
- Review, approve, or reject class representative (CR) applications
- View CRs, class groups, registered students, and platform activity logs
- Suspend or reactivate CR accounts
- Receive notifications

**Class representative**
- Manage one class group with a secure registration code (copy and regenerate)
- Verify or reject student registrations, and reset a student's password
- Create, edit, and archive courses
- Create attendance sessions with QR, PIN, or QR + PIN, a GPS radius, and a late-attendance window (0–60 minutes)
- Open sessions manually; sessions close automatically when their window ends
- Review late submissions
- Attendance reports with filters, exportable to Excel, CSV, and PDF, or printable

**Student**
- Register with a full name, matric number, and class registration code
- Sign in with matric number and password
- View courses, mark attendance (QR scan or PIN, plus a GPS check), and see attendance history and rate
- Receive notifications and change their own password

## Tech stack

- **Frontend:** TanStack Start (React 19, TypeScript), Vite, Tailwind CSS v4, shadcn/ui, TanStack Query
- **Backend:** Supabase (Auth, PostgreSQL, Row Level Security, Edge Functions, pg_cron)
- **Other:** jsQR and qrcode.react (QR), ExcelJS and jsPDF (exports), Vitest (tests)
- **Hosting:** Vercel

## How it works

- **Roles** are stored in the database, never chosen by the client. Anonymous visitors can read nothing.
- **Row Level Security** is enabled on every table. Each role can only read its own data, and a CR can never see another CR's class.
- **Privileged actions** (approving CRs, verifying students, opening and closing sessions, submitting attendance) run as database functions that check the caller's role themselves.
- **Matric-number sign-in** goes through Edge Functions. Students get an internal alias email that is never shown, and all sign-in failures return the same message, so matric numbers cannot be discovered.
- **Attendance is validated on the server:** credentials, time window, GPS accuracy, distance from the class location, and one submission per student per session. The client never decides.
- **Rate limiting** protects registration, sign-in, and password resets.

## Project structure

```
src/
  components/rollcall/   App screens: auth, admin, CR, student, reports
  components/ui/         shadcn/ui components
  lib/                   Supabase client, auth, data hooks, validation, exports
  routes/                TanStack Start routes
  test/                  Vitest tests
supabase/
  migrations/            Numbered SQL files (run in order)
  functions/             Edge Functions (Deno)
```

## Getting started

### Prerequisites
- Node.js 20.19 or newer
- A [Supabase](https://supabase.com) project

### 1. Install
```sh
git clone https://github.com/Gremlin-dev-dev/RollCall-Pro/
cd RollCall-Pro
npm install
```

### 2. Database
In the Supabase Dashboard, open **SQL Editor** and run the files from `supabase/migrations/`, one file per query, in this order:

| # | File | Purpose |
|---|------|---------|
| 1 | `001_core_schema.sql` | Tables, enums, constraints, indexes |
| 2 | `002_helpers.sql` | Role helpers, notifications, rate limiting |
| 3 | `003_rls.sql` | Row Level Security and table permissions |
| 4 | `004_workflows.sql` | Business logic functions |
| 5 | `006_service_role_grants.sql` | Table access for Edge Functions |
| 6 | `008_lock_function_access.sql` | Locks function access (security) |
| 7 | `009_auto_close.sql` | Automatic session closing |
| 8 | `010_schedule_auto_close.sql` | Runs the auto-closer every minute (pg_cron) |

If `010` fails on its first line, enable **pg_cron** under **Database → Extensions** and run it again.

### 3. Authentication settings
In the Supabase Auth settings, turn **off** "Allow new users to sign up". All accounts are created by Edge Functions.

### 4. Create the administrator
1. In **Authentication → Users**, add a user with an email and a strong password, and tick **Auto Confirm User**.
2. Open `005_bootstrap_admin.sql`, replace `YOUR_ADMIN_EMAIL` with that email, and run it once.

There can only ever be one administrator.

### 5. Edge Functions
Deploy these functions from `supabase/functions/`:

| Function | Purpose |
|----------|---------|
| `cr-register` | CR applications |
| `student-register` | Student registration |
| `student-login` | Matric-number sign-in |
| `reset-student-password` | CR-initiated student password reset |

With the Supabase CLI:
```sh
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase functions deploy cr-register --no-verify-jwt --use-api
npx supabase functions deploy student-register --no-verify-jwt --use-api
npx supabase functions deploy student-login --no-verify-jwt --use-api
npx supabase functions deploy reset-student-password --no-verify-jwt --use-api
```
These functions validate their callers themselves, so JWT verification is turned off. They are also rate-limited.

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically.

### 6. Environment variables
Copy `.env.example` to `.env`:

| Variable | Description |
|----------|-------------|
| `VITE_SUPABASE_URL` | Your project URL |
| `VITE_SUPABASE_ANON_KEY` | Your public anon key |

Never put the service-role key in the frontend or commit it.

Optional Edge Function secret: `STUDENT_EMAIL_DOMAIN` sets the domain used for students' internal alias emails. Set it only if account creation fails with an invalid-email error.

### 7. Run
```sh
npm run dev
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run preview` | Preview the production build |
| `npm run lint` | Lint the code |
| `npm run format` | Format the code |
| `npm test` | Run the tests |

## Testing

- `npm test` runs the unit tests.
- `supabase/migrations/007_security_checks.sql` is a security self-test. Run it in the SQL Editor. It simulates anonymous, student, and CR callers and prints PASS/FAIL for each check. It always ends with an intentional error that rolls everything back, and the error text is the report.

## Deployment (Vercel)

1. Push the repository to GitHub and import it in Vercel.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables before the first deploy.
3. Deploy. The build uses `npm run build`, and the Vercel output format is selected automatically.
4. In Supabase Auth settings, set the **Site URL** to your Vercel URL.

Camera (QR scanning) and location only work on `https` pages or `localhost`.

## Security notes

- Keep Row Level Security enabled on every table.
- New database functions are not callable by clients by default. Grant `EXECUTE` only to the roles that need it.
- Never commit `.env` files or keys, and never commit a real admin email into `005_bootstrap_admin.sql`.

## Known limitations

- Students have no email, so they cannot reset their own password. A CR resets it for them, or you can reset it from the Supabase dashboard.
- GPS checks can be spoofed by a determined user with a modified device. The PIN/QR and radius check make this difficult, not impossible.
- CR email addresses are not verified. Admin approval is the safeguard.
- Class group details cannot be edited after creation in the current interface.

## License

Not yet specified.
