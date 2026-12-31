-- Library first: a page is kept as soon as it is uploaded, then read.
--   status     where the page is: waiting (kept, not read yet), reading, ready, needs_look
--   status_at  when the status last changed; a page "reading" for over 3 minutes was cut off
--   thumb_key  the small picture for "My recipes", in the private bucket; null on older pages
--   model_key  the smaller copy that is sent to the model for reading, in the private bucket;
--              null on older pages
--   template   the document type to read the page as; null on older pages (their recipes say)
-- Pages saved before this file are all ready. No cascades.
-- Run once, locally and in Neon (paste into the SQL editor there):
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/heirloom/sql/005_page_status.sql

alter table pages add column if not exists status text not null default 'ready'
  check (status in ('waiting', 'reading', 'ready', 'needs_look'));
alter table pages add column if not exists status_at timestamptz not null default now();
alter table pages add column if not exists thumb_key text unique;
alter table pages add column if not exists model_key text unique;
alter table pages add column if not exists template text;

-- The duplicate check: "has this owner kept this exact file before".
create index if not exists pages_owner_hash on pages (owner, image_hash);
