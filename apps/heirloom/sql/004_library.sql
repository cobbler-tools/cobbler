-- Library: saved pages and the recipes (or other documents) transcribed from them.
--   batches  one upload of one or more pages (today always one page)
--   pages    one original image, stored privately; the row holds its storage key, never the image
--   recipes  one saved document, exactly as edited on the keepsake
-- Every row carries its owner (emails.id). Every read and write in the app checks it.
-- The saved-page limits are in apps/heirloom/lib/limits.ts.
-- Run once, locally and in Neon (paste into the SQL editor there):
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/heirloom/sql/004_library.sql

create table if not exists batches (
  id         uuid        primary key default gen_random_uuid(),
  owner      bigint      not null references emails (id),
  created_at timestamptz not null default now()
);
create index if not exists batches_owner on batches (owner);

-- `image_key` is "originals/<owner id>/<page id>" in the private bucket.
-- `image_hash` is the sha-256 of the image, in hex, so duplicates can be found later.
-- `version` goes up by one on every save of the page's recipes, so two tabs or devices
-- cannot silently overwrite each other: a save based on an older version is refused.
create table if not exists pages (
  id                uuid        primary key default gen_random_uuid(),
  batch_id          uuid        not null references batches (id),
  owner             bigint      not null references emails (id),
  image_key         text        not null unique,
  image_type        text        not null check (image_type in ('image/jpeg', 'image/png', 'image/webp')),
  original_filename text,
  position_in_batch integer     not null default 0,
  page_number       integer,
  image_hash        text        not null,
  version           integer     not null default 1,
  created_at        timestamptz not null default now()
);
create index if not exists pages_owner on pages (owner);
create index if not exists pages_batch on pages (batch_id);

-- `template` is the document type (e.g. 'recipe'); the table is named for the first one.
-- `fields` is the document as edited: values, changed headings, filled-in blank fields.
-- `source` is a list of { "page_id": "<uuid>", "position": <number> }: the page or pages
-- the document was transcribed from, and its place on each.
create table if not exists recipes (
  id         uuid        primary key default gen_random_uuid(),
  owner      bigint      not null references emails (id),
  template   text        not null,
  title      text        not null default '',
  fields     jsonb       not null,
  language   text,
  layout     text        not null,
  source     jsonb       not null check (jsonb_typeof(source) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recipes_owner_created on recipes (owner, created_at desc);

-- Answers "which recipes come from this page":
--   select id from recipes where owner = $1 and source @> '[{"page_id": "<uuid>"}]';
create index if not exists recipes_source on recipes using gin (source jsonb_path_ops);
