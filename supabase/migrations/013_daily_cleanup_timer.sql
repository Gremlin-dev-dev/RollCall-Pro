select cron.unschedule(jobid) from cron.job where jobname = 'rollcall-purge-old-data';

select cron.schedule('rollcall-purge-old-data', '0 3 * * *', $$select public.purge_old_data();$$);

select jobname, schedule, active from cron.job where jobname = 'rollcall-purge-old-data';
