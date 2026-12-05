# RollCall Pro

A university attendance management system. Class representatives open attendance sessions, students check in with a QR code or PIN from inside the allowed area, and an administrator oversees the platform.

**Live site:** https://rollcallpro.vercel.app

## Contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [How it works](#how-it-works)
4. [Project structure](#project-structure)
5. [Setup guide (from zero)](#setup-guide-from-zero)
6. [Day-to-day: making changes](#day-to-day-making-changes)
7. [Automatic background jobs](#automatic-background-jobs)
8. [Password resets](#password-resets)
9. [Privacy and data retention](#privacy-and-data-retention)
10. [Security checks](#security-checks)
11. [Troubleshooting](#troubleshooting)
12. [Known limitations and roadmap](#known-limitations-and-roadmap)

---

## Features

**Platform administrator** (exactly one account)
- Review, approve, or reject class representative (CR) applications
- View CRs, class groups, registered students, and activity logs
- Suspend or reactivate CR accounts
- Receive notifications

**Class representative (CR)**
- Manage one class group: edit its details, copy or regenerate the registration code
- Verify or reject student registrations (each student's profile photo is shown)
- Approve or reject a student's request to switch to a new phone
- Reset a student's forgotten password (shows a temporary password once)
- Create, edit, archive, and restore courses
- Create attendance sessions for a week and venue (QR, PIN, or both, GPS radius, late window of 0 to 60 minutes)
- Edit or delete a session that has not opened yet
- Share a check-in link (WhatsApp, Snapchat, anywhere) that opens the students' check-in for that session. The PIN is only put in the link if the CR chooses to
- Open sessions by hand; sessions **close automatically** when their window ends
- See each session's attendance and **change a student's status** with a required reason (for example when a phone failed)
- Accept or reject late submissions
- Attendance reports with filters, exported to Excel, CSV, and PDF, or printed
- Forgot password through a 6-digit email code
- Reapply (up to 3 times) if an application is rejected

**Student**
- Register with full name, matric number, and the class registration code
- Upload a profile photo, and register their phone as their attendance device (passkey)
- Sign in with matric number and password
- View courses, mark attendance (QR scan or PIN, a passkey check on their registered phone, plus a GPS check), see attendance history and rate
- Change their own password

**Everyone**
- Install as an app on a phone or computer (PWA), with a bottom navigation bar on phones
- Notifications inside the app with an unread count
- A privacy notice that must be accepted once
- Confirmation dialogs before important actions, and smooth animations

## Tech stack

| Area | What is used |
|---|---|
| Frontend | TanStack Start (React 19, TypeScript), Vite, Tailwind CSS v4, shadcn/ui, TanStack Query |
| Backend | Supabase: Auth, PostgreSQL, Row Level Security, Edge Functions, pg_cron |
| Email | Brevo (SMTP) for the password reset code |
| QR and exports | jsQR, qrcode.react, ExcelJS, jsPDF |
| Tests | Vitest |
| Hosting | Vercel |

## How it works

- **Roles live in the database.** Anonymous visitors can read nothing. Nobody can give themselves a role.
- **Row Level Security (RLS)** is on for every table. Each person only sees their own data, and a CR can never see another CR's class.
- **Important actions are database functions** that check the caller's role themselves (approving CRs, verifying students, opening and closing sessions, submitting attendance, and so on).
- **Function access is locked down.** Only an allow-list of functions can be called from the browser. Internal helpers cannot (see `008`).
- **Matric-number sign-in** goes through Edge Functions. Each student gets a hidden internal email. Every sign-in failure shows the same message, so matric numbers cannot be discovered.
- **Attendance is checked on the server:** PIN or QR, time window, GPS accuracy, distance from the class location, and one submission per student per session. The phone never decides.
- **Device binding:** each student registers their phone as a passkey. Attendance can only be submitted through the `passkey` Edge Function, which first checks the phone's fingerprint, face unlock, PIN or pattern. A new phone needs the CR's approval.
- **Profile photos** live in a private storage bucket. Only the student, their CR, and the administrator can see a photo.
- **Rate limiting** protects registration, sign-in, and password resets.

### Database tables

| Table | Purpose |
|---|---|
| `profiles` | Every account: role, status, name, matric number, privacy consent, profile photo |
| `cr_applications` | CR applications and their review result |
| `class_groups` | One class per CR |
| `class_codes` | The registration code (the hash is never readable by the app) |
| `student_memberships` | Which class a student belongs to and whether the CR verified them |
| `courses` | Courses of a class |
| `attendance_sessions` | Sessions with times, GPS point, radius, late window |
| `session_credentials` | The PIN and QR secret of a session (CR only) |
| `attendance_records` | One record per student per session, with status and optional override reason |
| `attendance_attempts` | Failed PIN counters (internal) |
| `notifications` | Messages shown inside the app |
| `activity_logs` | What happened and who did it (admin only) |
| `rate_limit_events` | Rate limiting counters (internal) |
| `student_devices` | Each student's registered phone (passkey) and device change requests |
| `webauthn_challenges` | One-time device check challenges (internal) |

## Project structure

```
public/
  manifest.webmanifest   App name, colours, icons (PWA)
  sw.js                  Service worker (offline page only)
  offline.html           Page shown when there is no internet
  icons/                 App icons (192, 512, maskable 512, apple-touch 180)
src/
  components/rollcall/   Screens: auth, admin, CR, student, reports, dialogs
  components/ui/         shadcn/ui components
  lib/                   Supabase client, auth, data hooks, validation, exports, privacy text
  routes/                TanStack Start routes
  test/                  Vitest tests
supabase/
  migrations/            Numbered SQL files (see the table below)
  functions/             Edge Functions (Deno)
  config.toml            Edge Function settings
```

---

## Setup guide (from zero)

### Step 0. What you need
- Node.js 20.19 or newer
- A free [Supabase](https://supabase.com) account and a new project
- A free [Brevo](https://www.brevo.com) account (for password reset emails)
- A [Vercel](https://vercel.com) account and this repository on GitHub

### Step 1. Get the code
```sh
git clone <your-repo-url>
cd <your-repo-folder>
npm install
```

### Step 2. Run the database files
In the Supabase Dashboard open **SQL Editor**. Run the files in `supabase/migrations/` **in number order, one file per query.** Two files are special (marked below).

| # | File | What it does | When |
|---|---|---|---|
| 001 | `001_core_schema.sql` | Tables, rules, indexes | Once |
| 002 | `002_helpers.sql` | Role checks, notifications, logging, rate limiting | Once |
| 003 | `003_rls.sql` | Row Level Security and table permissions | Once |
| 004 | `004_workflows.sql` | Main actions: CR approval, class and code, verification, sessions, attendance | Once |
| 005 | `005_bootstrap_admin.sql` | **Special.** Creates the administrator account | Once, after Step 4 below |
| 006 | `006_service_role_grants.sql` | Lets the Edge Functions read and write tables | Once |
| 007 | `007_security_checks.sql` | **Special.** Security self-test | Any time (see [Security checks](#security-checks)) |
| 008 | `008_lock_function_access.sql` | Locks function access to an allow-list | Safe to re-run any time |
| 009 | `009_auto_close.sql` | Automatic session closing (the functions) | Once |
| 010 | `010_schedule_auto_close.sql` | Runs the auto-closer every minute (pg_cron) | Once |
| 011 | `011_cr_tools.sql` | Manual attendance fix, edit session, delete session | Once |
| 012 | `012_privacy_and_reapply.sql` | Privacy consent, CR reapply, data cleanup function | Once |
| 013 | `013_schedule_purge.sql` | Runs the daily data cleanup (pg_cron) | Once |
| 014 | `014_session_venue.sql` | Venue for sessions (for example LT3) | Once |
| 015 | `015_profile_photos.sql` | Profile photos: private storage bucket, rules, CR can only verify students with a photo | Once |
| 017 | `017_checkin_distance.sql` | Live distance on the check-in screen (the server works it out; venue coordinates never reach the phone) | Once |
| 016 | `016_device_binding.sql` | Passkey device binding and device change approvals. Closes the old direct attendance route | Once |

Notes:
- **Editing class details has no SQL file.** It uses permissions from `003`.
- If `010` fails on its first line, enable **pg_cron** in **Database > Extensions** and run it again.
- After the last file, run `008` once more. It ends by listing what signed-in users can call. You should see **29 rows**.

### Step 3. Turn off public sign-up
In Supabase **Authentication** settings, turn **off** "Allow new users to sign up". Every account is created by Edge Functions, so nobody can sign up directly.

### Step 4. Create the administrator
1. In **Authentication > Users**, click **Add user**, enter your email and a strong password, and tick **Auto Confirm User**.
2. Open `005_bootstrap_admin.sql`, replace `YOUR_ADMIN_EMAIL` with that email, and run it once.

Only one administrator can ever exist. Do not commit your real email into that file.

### Step 5. Set up password reset emails (Brevo)
CRs reset a forgotten password with a 6-digit code sent by email. Supabase's built-in email sender is too limited for real use, so connect Brevo.

**5a. Brevo account**
1. Sign up at brevo.com (the free plan allows 300 emails a day).
2. Open your profile menu > **Senders, Domains & Dedicated IPs** > **Senders** > **Add a sender**.
3. Name: `RollCall Pro`. Email: an address you own and can open. Brevo emails you a code to verify it.
4. Open your profile menu > **SMTP & API** > **SMTP** tab. Note the **Login** (looks like `xxxx@smtp-brevo.com`).
5. Click **Generate a new SMTP key** and copy it straight away (it is shown only once).

**5b. Connect it to Supabase**
Go to **Project Settings > Authentication > SMTP Settings**, turn on **Enable custom SMTP**, and enter:

| Field | Value |
|---|---|
| Sender email | the sender you verified in Brevo |
| Sender name | `RollCall Pro` |
| Host | `smtp-relay.brevo.com` |
| Port | `587` |
| Username | the Brevo **Login** |
| Password | the Brevo **SMTP key** |

**5c. Make the email show a code**
Go to **Authentication > Email Templates > Reset Password**.
- Subject: `Your RollCall Pro reset code`
- Body:
```html
<h2>Reset your RollCall Pro password</h2>
<p>Your 6-digit code is:</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:bold">{{ .Token }}</p>
<p>It expires in 10 minutes. If you did not ask for this, you can ignore this email.</p>
```

**5d. Code rules**
In the **Email** provider settings (Authentication > Sign In / Providers > Email), set **Email OTP Expiration** to `600` (10 minutes) and **Email OTP Length** to `6`.

Free sender addresses (such as Gmail) can land in spam. For dependable delivery, buy a cheap domain later and use a sender on that domain.

### Step 6. Deploy the Edge Functions
| Function | What it does | How to deploy |
|---|---|---|
| `cr-register` | CR applications | Supabase CLI |
| `student-register` | Student registration | Supabase CLI |
| `student-login` | Matric-number sign-in | Supabase CLI |
| `reset-student-password` | CR resets a student's password | CLI **or** dashboard editor |
| `passkey` | Device binding: registers a student's phone, checks it, and records attendance | CLI **or** dashboard editor |

The first three share code in `supabase/functions/_shared/common.ts`, so use the CLI:
```sh
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase functions deploy cr-register --no-verify-jwt --use-api
npx supabase functions deploy student-register --no-verify-jwt --use-api
npx supabase functions deploy student-login --no-verify-jwt --use-api
npx supabase functions deploy reset-student-password --no-verify-jwt --use-api
npx supabase functions deploy passkey --no-verify-jwt --use-api
```
- `--use-api` means Docker is not needed.
- If the CLI asks "Deploy 1 function?", use the **keyboard**: Left arrow to pick Yes, then Enter. Clicking does nothing.
- **Verify JWT is switched off** on all five. They check the caller themselves and are rate-limited.

**Deploying `reset-student-password` or `passkey` from the dashboard instead:** each is a single file with no shared imports. Go to **Edge Functions > Deploy a new function > Via Editor**, name it exactly `reset-student-password` (or `passkey`), paste the contents of its `index.ts`, deploy, then switch **Verify JWT** off in the function settings.

**About `passkey`:** passkeys are tied to the web address. It uses `rollcallpro.vercel.app` by default. If you move to another domain, set the secrets `PASSKEY_RP_ID` (for example `app.yourschool.edu.ng`) and `PASSKEY_ORIGIN` (for example `https://app.yourschool.edu.ng`), and students must register their phones again. Passkeys do not work on Vercel preview links.

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically.

Optional secret: `STUDENT_EMAIL_DOMAIN` sets the domain used for students' hidden alias emails. Set it only if student registration fails with an invalid-email error.

### Step 7. Environment variables
Copy `.env.example` to `.env`:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Your project URL (Project Settings > API) |
| `VITE_SUPABASE_ANON_KEY` | Your public anon key |

**Never** put the service-role key in the app or commit it. `.env` is already in `.gitignore`.

### Step 8. Run it
```sh
npm run dev
```

### Step 9. Deploy to Vercel
1. Push the repository to GitHub and import it in Vercel.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables **before** the first deploy.
3. Deploy. The build runs `npm run build` and Vercel's output format is selected automatically.
4. After changing an environment variable, **redeploy**. These values are baked in at build time.
5. In Supabase Auth settings, set the **Site URL** to your Vercel link.

The camera (QR scanning) and location only work on `https` pages or `localhost`.

### Step 10. Install as an app (PWA)
- **Android and desktop Chrome or Edge:** an **Install app** button appears on the sign-in page and in the top bar. It disappears once installed.
- **iPhone:** the same button opens short steps: open in Safari, tap Share, then **Add to Home Screen**.
- The service worker does **not** cache the app or data. It only shows an offline page, so people always get the newest version.

---

## Day-to-day: making changes

### Changing the app
1. Edit the files.
2. Run `npm run lint` and `npm run build` to check.
3. Push to GitHub. Vercel redeploys automatically.

### Changing the database
1. Create a **new** file in `supabase/migrations/` with the next number, for example `014_short_description.sql`. Never edit an old file that has already been run.
2. Run it in the SQL Editor.
3. **If you added a function the app calls from the browser:** (never add `submit_attendance`, because attendance must go through the `passkey` function) add its name to the allow-list in `008_lock_function_access.sql` and run `008` again. Without this, the app gets "permission denied".
4. **If you added an internal function** (only other functions or the database use it): do not add it to the allow-list. Add it to the checks in `007`.
5. Run `007` to confirm everything is still locked down.

### Changing an Edge Function
Edit the file in `supabase/functions/` and deploy it again (Step 6).

### Naming rule for SQL files
`NNN_what_it_does.sql`, with a 3-digit number and a short plain name. Examples: `011_cr_tools.sql`, `012_privacy_and_reapply.sql`.

### Changing the privacy notice
Edit the text in `src/lib/privacy.ts`. Change `PRIVACY_VERSION` (for example to `2027-03`) and every user is asked to accept the new version once. Set `PRIVACY_CONTACT` to a real email address.

---

## Automatic background jobs

Two jobs run inside the database (pg_cron). No server is needed.

| Job | When | What it does |
|---|---|---|
| `rollcall-auto-close` | Every minute | Closes sessions whose end time plus late window has passed. Students who did not submit become absent, late submissions stay pending for the CR, and the CR gets a notification. A session that was never opened is closed quietly with nobody marked absent. |
| `rollcall-purge-old-data` | Daily at 03:00 UTC | Clears GPS coordinates on attendance records older than 12 months, deletes activity logs older than 24 months, and deletes failed-attempt counters older than 30 days. |

Check them in the SQL Editor:
```sql
select jobname, schedule, active from cron.job;
```
Stop one:
```sql
select cron.unschedule('rollcall-auto-close');
```
To bring it back, run `010` or `013` again.

## Password resets

| Who | How |
|---|---|
| **Student** | Asks their CR. The CR opens **Students** > **Reset password**, gets a temporary password (shown once), and gives it to the student. The student signs in and changes it under **Profile > Change password**. |
| **Class representative** | Sign-in screen > CR tab > **Forgot password?** > email > 6-digit code > new password. |
| **Administrator** | Reset it in the Supabase dashboard under **Authentication > Users**. |

## Privacy and data retention

- Everyone accepts the privacy notice once (new users at sign-up, existing users at their next sign-in).
- What is stored: name, matric number (CRs also give an email), class membership, attendance records, GPS coordinates at the moment attendance is submitted, and activity logs.
- The camera scans the QR code on the device and nothing is recorded. It is also used if a student takes their profile photo, and only that one photo is uploaded.
- Students also upload a profile photo. It is kept while they are in the class and deleted on request.
- Retention: GPS coordinates 12 months, activity logs 24 months. Change the numbers in `purge_old_data()` in `012_privacy_and_reapply.sql`, then run that function definition again.
- Have someone qualified review the notice for your institution before launch.

## Security checks

`007_security_checks.sql` simulates an anonymous visitor, a student, and a CR, and tries things they must not be able to do. It prints PASS or FAIL for each.

- Run it in the SQL Editor.
- It **always ends with a red error on purpose.** That rolls everything back so nothing is changed, and the error text is the report.
- Every line should say `PASS`. Run it again after any database change.

Rules to keep:
- Keep RLS on for every table.
- New functions are not callable from the browser until you add them to the allow-list in `008`.
- Never commit `.env`, keys, or a real admin email.

## Troubleshooting

| What you see | Cause and fix |
|---|---|
| A student registers but cannot sign in | The Edge Functions cannot read tables. Run `006_service_role_grants.sql`. |
| "permission denied for function ..." in the app | The function is not in the allow-list. Add it to `008` and run `008`. |
| "Docker is not running" when deploying a function | Add `--use-api` to the deploy command. |
| The CLI shows Yes / No and clicking does nothing | Use the keyboard: Left arrow, then Enter. |
| Reset code email does not arrive | Check the spam folder. Check the sender is verified in Brevo and the SMTP details are correct. Free sender addresses often land in spam. |
| Reset says the code is invalid | The code expires after 10 minutes. Ask for a new one. |
| Page says "Backend not configured" | `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` is missing. Add them in Vercel and redeploy. |
| Everyone suddenly sees "We could not load your account" | A database file was not run (for example `012`, which adds the privacy columns). Run the missing file. |
| QR scanning or location does not work | They need `https` or `localhost`, and the browser permission must be allowed. |
| Attendance says "This device is not registered yet" | The student has not set up a device. Open **Profile > Attendance device** and tap **Set up this device**. |
| Passkey setup says it is not available | The phone needs a screen lock (fingerprint, face, PIN or pattern). Use the live `https` address, not a preview link. Check **Edge Functions > passkey > Logs**. |
| Students cannot use their device after a domain change | Passkeys are tied to the address. Set `PASSKEY_RP_ID` and `PASSKEY_ORIGIN`, deploy `passkey` again, and have students register their phones again. |
| Sessions do not close by themselves | Check the job exists and is active: `select * from cron.job;`. Run `010` again. |
| A UI change does not show after deploy | Wait for Vercel to finish, then close and reopen the page. |
| `npm run lint` shows only "fast refresh" warnings in `components/ui` | Harmless. They come from the stock UI components. |

## Known limitations and roadmap

- **Students can sign in only with matric number**, and have no email, so they cannot reset a password themselves. A CR resets it for them.
- **Device binding is in place.** A friend cannot mark attendance for a student, because attendance needs that student's registered phone and its fingerprint, face unlock, PIN or pattern. Gaps that remain: a student at home with their own phone could still fake the GPS location if a friend sends them the QR or PIN. A face check at check-in (with liveness detection) is planned, after a legal review and a decision about cost.
- Rotating QR codes were considered and dropped, because most lecture halls have no projector and shared codes would expire in WhatsApp.
- Phones without a screen lock cannot create a passkey. The CR's manual attendance fix is the fallback.
- GPS checks can be faked by a determined user with a modified device. The PIN or QR plus the radius check make it hard, not impossible.
- CR email addresses are not verified at sign-up. Admin approval is the safeguard.
- Long lists load all rows at once. Pagination is planned for big classes.
- Only the validation and export helpers have automated tests. Tests for the database rules and a full end-to-end flow are planned.
- Notifications appear only inside the app. Email or push notifications are planned.

## License

Not yet specified.
