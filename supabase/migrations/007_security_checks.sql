-- =====================================================================
-- RollCall Pro 007: security self-test. Safe to run any time.
-- Run in: SQL Editor. It simulates anonymous, student and CR callers and
-- prints PASS/FAIL per check. It ALWAYS ends with an error on purpose:
-- that rolls everything back so nothing is ever changed. The "error"
-- text is your report. Read the lines that start with PASS or FAIL.
-- =====================================================================
do $$
declare
  v_student uuid := (select id from public.profiles where role = 'student' limit 1);
  v_cr uuid := (select id from public.profiles where role = 'cr' limit 1);
  report text := '';
  outcome text;
  n bigint;
begin
  -- ---- tables ----
  select count(*) into n from pg_tables where schemaname = 'public' and not rowsecurity;
  report := report || format(E'%s: RLS enabled on every public table (%s without)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- ---- anonymous ----
  begin
    set local role anon;
    perform 1 from public.profiles limit 1;
    outcome := 'FAIL';
  exception when insufficient_privilege then outcome := 'PASS';
  end;
  reset role;
  report := report || format(E'%s: anonymous cannot read profiles\n', outcome);

  begin
    set local role anon;
    perform 1 from public.attendance_records limit 1;
    outcome := 'FAIL';
  exception when insufficient_privilege then outcome := 'PASS';
  end;
  reset role;
  report := report || format(E'%s: anonymous cannot read attendance records\n', outcome);

  -- Internal helpers must be unreachable for anonymous AND signed-in callers.
  begin
    declare
      r text;
      t text;
      calls text[] := array[
        'select public.lookup_class_by_code(''AAAAA-AAAAA'')',
        'select public.check_rate_limit(''x'', 1, 1)',
        'select public.notify(gen_random_uuid(), ''account_updated'', ''t'')',
        'select public.log_activity(null, ''x'')',
        'select public.register_student(gen_random_uuid(), ''Test User'', ''T/1/1'', gen_random_uuid())',
        'select public.generate_class_code()',
        'select public.auto_close_expired_sessions()',
        'select public.finalize_session(gen_random_uuid(), true)',
        'select public.purge_old_data()',
        'select public.submit_attendance_for(gen_random_uuid(), gen_random_uuid(), null, null, 0, 0, 0)'
      ];
    begin
      foreach r in array array['anon', 'authenticated'] loop
        foreach t in array calls loop
          begin
            execute format('set local role %I', r);
            execute t;
            outcome := 'FAIL';
          exception
            when insufficient_privilege then outcome := 'PASS';
            when others then outcome := 'FAIL (callable, then errored)';
          end;
          reset role;
          report := report || format(E'%s: %s cannot run %s\n', outcome, r, split_part(substr(t, 15), '(', 1));
        end loop;
      end loop;
    end;
  end;

  begin
    set local role anon;
    perform public.submit_attendance(gen_random_uuid(), null, null, 0, 0, 0);
    outcome := 'FAIL';
  exception when insufficient_privilege then outcome := 'PASS';
  end;
  reset role;
  report := report || format(E'%s: anonymous cannot call submit_attendance\n', outcome);

  -- ---- student ----
  if v_student is null then
    report := report || E'SKIP: no student account yet\n';
  else
    perform set_config('request.jwt.claim.sub', v_student::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_student, 'role', 'authenticated')::text, true);

    set local role authenticated;
    select count(*) into n from public.session_credentials;
    reset role;
    report := report || format(E'%s: student sees no PIN/QR credentials (%s rows)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);

    set local role authenticated;
    select count(*) into n from public.attendance_sessions;
    reset role;
    report := report || format(E'%s: student cannot read raw sessions/GPS point (%s rows)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);

    set local role authenticated;
    select count(class_group_id) into n from public.class_codes;
    reset role;
    report := report || format(E'%s: student cannot read registration codes (%s rows)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);

    set local role authenticated;
    select count(*) into n from public.profiles where role = 'student';
    reset role;
    report := report || format(E'%s: student sees only their own student profile (%s rows)\n', case when n = 1 then 'PASS' else 'FAIL' end, n);

    begin
      set local role authenticated;
      update public.profiles set role = 'admin' where id = v_student;
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: student cannot change their own role\n', outcome);

    begin
      set local role authenticated;
      insert into public.attendance_records (session_id, student_id, class_group_id, status)
      values (gen_random_uuid(), v_student, gen_random_uuid(), 'present');
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: student cannot write attendance directly\n', outcome);

    begin
      set local role authenticated;
      perform public.admin_stats();
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: student cannot call admin_stats\n', outcome);

    begin
      set local role authenticated;
      perform public.review_cr_application(gen_random_uuid(), true, null);
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: student cannot approve CR applications\n', outcome);

    begin
      set local role authenticated;
      perform public.submit_attendance(gen_random_uuid(), null, null, 0, 0, 0);
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: student cannot skip the device check (direct attendance is closed)\n', outcome);

    begin
      set local role authenticated;
      perform public_key from public.student_devices limit 1;
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: student cannot read device keys\n', outcome);

    begin
      set local role authenticated;
      insert into public.student_devices (student_id, credential_id, public_key, status)
      values (v_student, 'test-credential', 'test-key', 'active');
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: student cannot register a device directly\n', outcome);

    begin
      set local role authenticated;
      perform 1 from public.webauthn_challenges limit 1;
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: student cannot read device challenges\n', outcome);

    set local role authenticated;
    select count(*) into n from public.student_devices where student_id <> v_student;
    reset role;
    report := report || format(E'%s: student sees no other students devices (%s rows)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);
  end if;

  -- ---- class representative ----
  if v_cr is null then
    report := report || E'SKIP: no approved CR yet\n';
  else
    perform set_config('request.jwt.claim.sub', v_cr::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_cr, 'role', 'authenticated')::text, true);

    set local role authenticated;
    select count(*) into n from public.profiles where role = 'admin';
    reset role;
    report := report || format(E'%s: CR cannot see the administrator profile (%s rows)\n', case when n = 0 then 'PASS' else 'FAIL' end, n);

    begin
      set local role authenticated;
      update public.profiles set role = 'admin' where id = v_cr;
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: CR cannot promote themselves\n', outcome);

    begin
      set local role authenticated;
      perform 1 from public.attendance_attempts limit 1;
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: CR cannot read internal attempt logs\n', outcome);

    begin
      set local role authenticated;
      perform public.admin_stats();
      outcome := 'FAIL';
    exception when insufficient_privilege then outcome := 'PASS';
    end;
    reset role;
    report := report || format(E'%s: CR cannot call admin_stats\n', outcome);
  end if;

  raise exception E'\n=== ROLLCALL PRO SECURITY REPORT (nothing was changed) ===\n%', report;
end $$;
