-- Rolled-back checks for change 3 (continued documents: storage), with made-up rows.
-- The statements are the ones in apps/heirloom/lib/library.ts, typed out by hand with the
-- ids filled in. Everything happens inside one transaction that ends with ROLLBACK.
-- If a statement in lib/library.ts changes, change it here too: nothing keeps them in step.
-- Run against the local database only, after sql/006_document_parts.sql. It uses psql's own
-- commands (\gset, \echo), so it cannot be pasted into Neon's SQL editor:
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/heirloom/sql/checks/006_document_parts.sql
-- Each step prints what to expect beside what it got. The refusals in steps 4 and 5 print
-- as ERROR lines: those are the expected result.
\set QUIET on
\pset format unaligned
\pset fieldsep ' | '
\pset tuples_only on
begin;

insert into emails (email) values ('part-check-one@example.test') returning id as o1 \gset
insert into emails (email) values ('part-check-two@example.test') returning id as o2 \gset

insert into recipes (owner, template, title, fields, layout, source)
  values (:o1, 'recipe', 'Made-up A', '{"values":{"title":"Made-up A"}}', 'classic', jsonb_build_array(jsonb_build_object('page_id', gen_random_uuid(), 'position', 1, 'starts_midway', false, 'ends_cut_off', true, 'end_marker', 'T.S.V.P.')))
  returning id as a \gset
insert into recipes (owner, template, title, fields, layout, source)
  values (:o1, 'recipe', '', '{"values":{"title":""}}', 'classic', jsonb_build_array(jsonb_build_object('page_id', gen_random_uuid(), 'position', 1, 'starts_midway', true, 'ends_cut_off', false, 'start_marker', '(suite)')))
  returning id as b \gset
insert into recipes (owner, template, title, fields, layout, source)
  values (:o1, 'recipe', 'Made-up C', '{}', 'classic', jsonb_build_array(jsonb_build_object('page_id', gen_random_uuid(), 'position', 1)))
  returning id as c \gset
insert into recipes (owner, template, title, fields, layout, source)
  values (:o1, 'recipe', 'Made-up D', '{}', 'classic', jsonb_build_array(jsonb_build_object('page_id', gen_random_uuid(), 'position', 1)))
  returning id as d \gset

-- Names for the rows, and a fingerprint of everything in a row except its link.
create temp view parts as
  select case id when :'a' then 'A' when :'b' then 'B' when :'c' then 'C' when :'d' then 'D' end as name,
         case part_of when :'a' then 'A' when :'b' then 'B' when :'c' then 'C' when :'d' then 'D' else '-' end as part_of,
         coalesce(part_order::text, '-') as part_order,
         md5(row(owner, template, title, fields, language, layout, source, created_at, updated_at)::text) as rest_of_row
  from recipes where id in (:'a', :'b', :'c', :'d');
create temp table before as select name, rest_of_row from parts;

\echo
\echo == 0. Start: four made-up rows, none joined
select name, part_of, part_order from parts order by name;

\echo
\echo == 1. Join B onto A (owner one)
\echo -- lock both rows (expect 2 rows)
select count(*) from (select id from recipes where owner = :o1 and id in (:'b', :'a') order by id for no key update) locked;
update recipes set part_of = :'a', part_order = 1 where id = :'a' and owner = :o1;
update recipes set part_of = :'a', part_order = 2 where id = :'b' and owner = :o1;
select name, part_of, part_order from parts order by name;
\echo -- rows whose text, title, source or dates changed (expect 0)
select count(*) from parts join before using (name) where parts.rest_of_row <> before.rest_of_row;

\echo
\echo == 2. Another owner asks for the same join
\echo -- rows the lock finds for owner two (expect 0, so the answer is not-found)
select count(*) from (select id from recipes where owner = :o2 and id in (:'b', :'a') order by id for no key update) locked;
\echo -- rows changed by owner two's update and separate statements (expect UPDATE 0 twice)
\set QUIET off
update recipes set part_of = :'c', part_order = 2 where id = :'b' and owner = :o2;
update recipes set part_of = null, part_order = null where id = :'b' and owner = :o2;
\set QUIET on
\echo -- parts of document A that owner two can see (expect 0)
select count(*) from recipes where owner = :o2 and part_of = :'a';

\echo
\echo == 3. Join C onto B, the last part (expect C in place 3)
update recipes set part_of = :'a', part_order = 3 where id = :'c' and owner = :o1;
select name, part_of, part_order from parts order by name;

\echo
\echo == 4. Join D onto A, which already has a part after it (expect the unique index to refuse: 23505)
savepoint s;
\set VERBOSITY verbose
update recipes set part_of = :'a', part_order = 2 where id = :'d' and owner = :o1;
\set VERBOSITY default
rollback to s;

\echo
\echo == 5. Rows the checks must refuse
savepoint s;
\echo -- a place of 0
update recipes set part_of = :'a', part_order = 0 where id = :'d';
rollback to s;
\echo -- a link without a place
update recipes set part_of = :'a' where id = :'d';
rollback to s;
\echo -- a later part pointing at itself
update recipes set part_of = :'d', part_order = 2 where id = :'d';
rollback to s;
\echo -- a "first" part pointing at another row
update recipes set part_of = :'a', part_order = 1 where id = :'d';
rollback to s;
\echo -- deleting a first part while others still point at it
delete from recipes where id = :'a' and owner = :o1;
rollback to s;

\echo
\echo == 6. Take out the middle part, B, of A B C (expect A 1, C 2, B on its own)
\echo -- lock the document's parts (expect 3)
select count(*) from (select id, part_order from recipes where owner = :o1 and part_of = :'a' order by id for no key update) locked;
update recipes set part_of = null, part_order = null where id = :'b' and owner = :o1;
update recipes set part_of = :'a', part_order = 1 where id = :'a' and owner = :o1;
update recipes set part_of = :'a', part_order = 2 where id = :'c' and owner = :o1;
select name, part_of, part_order from parts order by name;

\echo
\echo == 7. Join B onto C again, then delete the first part, A (expect C 1, B 2, both pointing at C, A gone)
update recipes set part_of = :'a', part_order = 3 where id = :'b' and owner = :o1;
\echo -- take A out: clear it, then renumber lowest first (C was 2, B was 3)
update recipes set part_of = null, part_order = null where id = :'a' and owner = :o1;
update recipes set part_of = :'c', part_order = 1 where id = :'c' and owner = :o1;
update recipes set part_of = :'c', part_order = 2 where id = :'b' and owner = :o1;
\set QUIET off
delete from recipes where id = :'a' and owner = :o1;
\set QUIET on
select name, part_of, part_order from parts order by name;

\echo
\echo == 8. Separate B from the two-part document C B (expect both on their own)
update recipes set part_of = null, part_order = null where id = :'b' and owner = :o1;
update recipes set part_of = null, part_order = null where id = :'c' and owner = :o1;
select name, part_of, part_order from parts order by name;
\echo -- B, C, D: rows whose text, title, source or dates changed since the start (expect 0)
select count(*) from parts join before using (name) where parts.rest_of_row <> before.rest_of_row;

\echo
\echo == 9. Keep separate: one key added to the source entry of B
update recipes set source = coalesce(
  (select jsonb_agg(entry || '{"standalone": true}'::jsonb) from jsonb_array_elements(source) as entry), source)
  where id = :'b' and owner = :o1;
select source - 'x' from (select jsonb_array_elements(source) - 'page_id' as source from recipes where id = :'b') e;

\echo
\echo == 10. Same-page merge into B: what the read found is dropped, position and standalone stay
select source->0->>'page_id' as page from recipes where id = :'b' \gset
update recipes set source = (
  select jsonb_agg(
    case when entry->>'page_id' = :'page'
      then jsonb_build_object('page_id', entry->'page_id', 'position', entry->'position')
        || case when entry->'standalone' = 'true'::jsonb then '{"standalone": true}'::jsonb else '{}'::jsonb end
      else entry end)
  from jsonb_array_elements(source) as entry)
  where id = :'b' and owner = :o1;
select jsonb_array_elements(source) - 'page_id' from recipes where id = :'b';

\echo
\echo == 11. The list query runs, as of change 4 (owner one has no pages: expect 0 rows)
select count(*) from (
  select pages.id as page_id, pages.batch_id, pages.position_in_batch,
         recipes.id, recipes.title, recipes.template, recipes.part_of, recipes.part_order,
         recipes.source->0 as entry,
         case when jsonb_typeof(recipes.source->0->'starts_midway') = 'boolean'
               and jsonb_typeof(recipes.source->0->'ends_cut_off') = 'boolean'
              then null else recipes.fields end as fields
  from pages left join recipes on recipes.owner = pages.owner and recipes.source->0->>'page_id' = pages.id::text
  where pages.owner = :o1
  order by pages.created_at desc, pages.id, (recipes.source->0->>'position')::int, recipes.id) listed;

rollback;
\echo
\echo == After ROLLBACK: made-up rows left behind (expect 0 and 0)
select count(*) from emails where email like 'part-check-%@example.test';
select count(*) from recipes where title like 'Made-up %';
