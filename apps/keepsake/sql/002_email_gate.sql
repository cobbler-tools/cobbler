-- Email gate: sign in with an emailed 6-digit code.
-- Run once:
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/keepsake/sql/002_email_gate.sql

-- Verified email addresses, and nothing else about the person.
create table if not exists emails (
  id          bigint generated always as identity primary key,
  email       text        not null unique,
  verified_at timestamptz not null default now()
);

-- One pending code per address. Until it is verified, the address is kept only
-- as a keyed hash, and the code only as a keyed hash.
create table if not exists email_codes (
  email_hash text        primary key,
  code_hash  text        not null,
  expires_at timestamptz not null,
  attempts   integer     not null default 0
);

-- One row per code request, for rate limiting only.
-- `key` is "email:<hash>" or "ip:<hash>", never a raw address.
create table if not exists code_requests (
  key          text        not null,
  requested_at timestamptz not null default now()
);
create index if not exists code_requests_key_time on code_requests (key, requested_at);
