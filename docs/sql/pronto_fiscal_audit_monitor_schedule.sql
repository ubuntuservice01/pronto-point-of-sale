-- Run ONLY after isolated QA, performance/security review and explicit deployment approval.
-- Enable pg_cron via Supabase Integrations first; verify job owner is the authorized database role.
-- Initial manual verification: select pronto_private.fiscal_monitor_scan();
-- Schedule (run once, check for existing named job first):
select cron.schedule('pronto-fiscal-monitor-30min','*/30 * * * *','select pronto_private.fiscal_monitor_scan();');
-- Verify cron.job and cron.job_run_details for this job, configure operator notification for failures.
-- Disable using cron.unschedule('pronto-fiscal-monitor-30min') if performance or integrity concerns arise.
