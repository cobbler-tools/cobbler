-- Free-use cap: how many free pages each visitor has transcribed on each (UTC) day.
-- One row per visitor per day; a day's global total is the sum of its rows.
-- `visitor` is a hash, never a raw address.
-- Run once:
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/keepsake/sql/001_free_pages.sql
create table if not exists free_pages (
  day     date    not null,
  visitor text    not null,
  pages   integer not null default 0 check (pages >= 0),
  primary key (day, visitor)
);
