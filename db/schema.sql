-- AEO Snapshot: database schema. Run once in the Supabase SQL editor of a NEW project.
-- Every table lives in schema "snap", so nothing here touches other data.

create schema if not exists snap;
create extension if not exists pgcrypto;

create table if not exists snap.audits (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  url          text not null,
  domain       text not null,
  country      text not null default 'IN',
  status       text not null default 'draft'
               check (status in ('draft','capturing','analysing','ready','failed')),
  brand        jsonb not null default '{}'::jsonb,   -- {name, aliases[], one_line, category, audience}
  competitors  jsonb not null default '[]'::jsonb,   -- [{name, domain}]
  questions    jsonb not null default '[]'::jsonb,   -- [{text, group}]
  keywords     jsonb not null default '[]'::jsonb,   -- ["search", ...]
  engines      jsonb not null default '["chatgpt","gemini","perplexity","aio"]'::jsonb,
  samples      int  not null default 2,
  site         jsonb not null default '{}'::jsonb,   -- site checks taken when the draft was made
  report       jsonb,
  est_cost_usd numeric,
  note         text,
  error        text,
  share_token  text unique default encode(gen_random_bytes(12), 'hex'),
  started_at   timestamptz,
  finished_at  timestamptz
);

create table if not exists snap.jobs (
  id           bigserial primary key,
  audit_id     uuid not null references snap.audits(id) on delete cascade,
  engine       text not null check (engine in ('chatgpt','gemini','perplexity','aio')),
  item_index   int  not null,          -- index into audits.questions (assistants) or audits.keywords (aio)
  sample_no    int  not null default 1,
  query        text not null,
  status       text not null default 'pending' check (status in ('pending','submitted','ok','failed')),
  task_id      text,
  submitted_at timestamptz,
  next_poll_at timestamptz,
  locked_until timestamptz,
  attempts     int  not null default 0,
  cost_usd     numeric not null default 0,
  answer       text,
  sources      jsonb,                  -- [{url, title}]
  organic      jsonb,                  -- Google only: [{position, url, title}]
  error        text,
  done_at      timestamptz
);

create index if not exists jobs_queue on snap.jobs (status, next_poll_at) where status in ('pending','submitted');
create index if not exists jobs_audit on snap.jobs (audit_id);

-- Money spent this calendar month (UTC), used by the spending cap.
create or replace view snap.month_spend as
  select coalesce(sum(cost_usd), 0)::numeric as usd
  from snap.jobs where done_at >= date_trunc('month', now());

-- The app connects with the database URL (server side only). Keep the schema closed to the public API roles.
revoke all on schema snap from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Scheduler: call the app's worker once a minute, so captures run with nobody online.
-- Run this AFTER the app is deployed. Replace the two placeholders first.
--
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
-- select cron.schedule('aeo-snapshot-worker', '* * * * *', $$
--   select net.http_post(
--     url := 'https://YOUR-APP.vercel.app/api/worker',
--     headers := jsonb_build_object('x-worker-secret', 'YOUR_WORKER_SECRET'),
--     timeout_milliseconds := 1000
--   );
-- $$);
-- To stop it: select cron.unschedule('aeo-snapshot-worker');

-- Throttle for worker runs started from the progress page (the scheduler is not throttled).
create table if not exists snap.state (key text primary key, at timestamptz not null default 'epoch');
insert into snap.state (key) values ('tick') on conflict do nothing;
