-- Pages of another kind: a read that finds no document of the page's template (a letter
-- among recipes, a snapshot, a screenshot) keeps the page and sets it aside.
--   looks_like  what the read said the page looks like instead: letter, journal, list,
--               photo, screen or other (lib/pages.ts). Null on every other page.
--   status      gains 'set_aside': kept, read once, not read again until its kind can be.
--               "needs_look" stays for reads that went wrong.
-- When a template for that kind exists, these pages can be read from the copies already
-- kept: nothing is uploaded again.
-- Safe to run more than once. Run locally and in Neon (paste into the SQL editor there),
-- BEFORE the code that uses it is deployed:
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/heirloom/sql/007_page_set_aside.sql

alter table pages add column if not exists looks_like text;

alter table pages drop constraint if exists pages_status_check;
alter table pages add constraint pages_status_check
  check (status in ('waiting', 'reading', 'ready', 'needs_look', 'set_aside'));
