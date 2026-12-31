-- Plans: how much each verified email may transcribe in a day.
--   free    the default: the normal free daily limit
--   comped  a higher daily limit, for invited testers (later: the plan paid features check)
--   dev     no per-person limit, for development
-- The limits themselves are in apps/heirloom/lib/limits.ts. Every plan still counts
-- toward the global daily budget.
-- Run once, locally and in Neon (paste into the SQL editor there):
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/heirloom/sql/003_plans.sql
alter table emails
  add column if not exists plan text not null default 'free'
  check (plan in ('free', 'comped', 'dev'));

-- To set someone's plan (the address must have signed in once, and is stored in lower case).
-- It takes effect on their next transcription. Run by hand; never commit a real address.
--   update emails set plan = 'comped' where email = 'someone@example.com';
--   update emails set plan = 'free'   where email = 'someone@example.com';
--
-- To see who is not on the free plan:
--   select email, plan from emails where plan <> 'free' order by email;
