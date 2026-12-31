-- Continued documents: one document written over several pages.
-- Every part stays its own row. Joining links them; separating clears the link.
--   part_of     the id of the document's first part; null for a document that is not joined.
--               The first part points at itself.
--   part_order  this part's place in the document, from 1; null when part_of is null.
-- No cascade: a first part cannot be deleted while others point at it. The app moves the
-- link to the next part first, in the same transaction.
-- The app checks owner and template when joining (lib/library.ts); nothing here does.
-- Run once, locally and in Neon (paste into the SQL editor there). The "add constraint"
-- lines fail if this file is run a second time:
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/heirloom/sql/006_document_parts.sql

alter table recipes add column if not exists part_of uuid references recipes (id);
alter table recipes add column if not exists part_order integer;

-- Both set, or neither.
alter table recipes add constraint recipes_part_link
  check ((part_of is null) = (part_order is null));

-- Places count from 1.
alter table recipes add constraint recipes_part_order_from_one
  check (part_order >= 1);

-- The first part, and only the first part, points at itself.
alter table recipes add constraint recipes_part_first
  check ((part_of = id) = (part_order = 1));

-- "The parts of this document, in order." Unique, so two joins at once can't take the same
-- place. When the app renumbers parts it updates one row at a time, lowest place first, so
-- this index never trips part-way through.
create unique index if not exists recipes_part_of on recipes (part_of, part_order) where part_of is not null;
