# RollCall Pro: Supabase backend

## 1. Database (SQL Editor, one file per query, in order)
1. `migrations/001_core_schema.sql`
2. `migrations/002_helpers.sql`
3. `migrations/003_rls.sql`
4. `migrations/004_workflows.sql`
5. `migrations/006_service_role_grants.sql`
6. `migrations/008_lock_function_access.sql` (security: run last, and again after any new function)
5. `migrations/005_bootstrap_admin.sql` (edit the admin email first; run once)

Auth settings: turn OFF "Allow new users to sign up". All accounts are created by Edge Functions.

## 2. Edge Functions (run in the project root, in a terminal)
```sh
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase functions deploy cr-register --no-verify-jwt
npx supabase functions deploy student-register --no-verify-jwt
npx supabase functions deploy student-login --no-verify-jwt
```
Optional secret (only if account creation fails with an invalid-email error): set
`STUDENT_EMAIL_DOMAIN` to a domain you control, e.g.
`npx supabase secrets set STUDENT_EMAIL_DOMAIN=students.yourdomain.com`.
`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to functions automatically.

## 3. Frontend
Copy `.env.example` to `.env` and fill in the project URL and anon key. Never put the service-role key there.
