-- Pronto Rewards Phase 10.1: automatic FIFO expiry after deployment.
-- Idempotently ensure pg_cron is available and named job executes every 15 minutes.
create extension if not exists pg_cron;
select cron.schedule('pronto-rewards-expire-points','*/15 * * * *','select pronto_private.loyalty_expire_due_batch(100)');
