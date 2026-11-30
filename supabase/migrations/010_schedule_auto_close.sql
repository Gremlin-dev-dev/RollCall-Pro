create extension if not exists pg_cron with schema pg_catalog;

select cron.unschedule(jobid) from cron.job where jobname = 'rollcall-auto-close';

select cron.schedule('rollcall-auto-close', '* * * * *', $$select public.auto_close_expired_sessions();$$);

select jobname, schedule, active from cron.job where jobname = 'rollcall-auto-close';
