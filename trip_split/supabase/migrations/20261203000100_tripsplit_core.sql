-- TripSplit: core tables, security rules and the made-up demo group.
-- The website only reads. Every write goes through the Edge Functions (agent, review), which use the secret key.

-- 1. The trip group (made-up people). The code is what the AI writes; names and nicknames are how people talk.
create table if not exists public.members (
  id text primary key,
  name text not null unique,
  nicknames text not null default '',
  is_organizer boolean not null default false,
  sort int not null default 0
);

-- 2. Every expense the agent has read. This is the trip ledger: memory across sessions.
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  session_id text not null default '',
  speaker_id text references public.members(id),
  status text not null check (status in ('logged', 'needs_info', 'held', 'rejected')),
  status_reason text not null default '',
  message text not null default '',
  description text not null default '',
  payer_id text references public.members(id),
  amount numeric(14, 2),
  currency text not null default '',
  expense_date date,
  rate numeric(20, 10),
  rate_date date,
  usd_cents integer,
  split jsonb not null default '[]'::jsonb,
  flags text[] not null default '{}',
  agent_notes text[] not null default '{}',
  dedupe_key text,
  ai_model text not null default '',
  reviewed_by text not null default '',
  reviewed_at timestamptz
);

-- The same expense (same payer, amount, currency and date) can never be in the ledger twice.
create unique index if not exists expenses_one_live
  on public.expenses (dedupe_key)
  where dedupe_key is not null and status in ('logged', 'held');

create index if not exists expenses_session on public.expenses (session_id, created_at);

-- 3. The conversation in each chat session: memory within a session.
create table if not exists public.chat_turns (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  session_id text not null,
  role text not null check (role in ('user', 'agent')),
  speaker_id text,
  text text not null,
  expense_id uuid
);
create index if not exists chat_turns_session on public.chat_turns (session_id, id);

-- 4. Settle-up drafts. Nothing reaches Discord until the organizer approves one.
create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status text not null check (status in ('waiting', 'posted', 'rejected')),
  transfers jsonb not null default '[]'::jsonb,
  balances jsonb not null default '[]'::jsonb,
  expense_count int not null default 0,
  total_cents int not null default 0,
  draft_text text not null default '',
  final_text text not null default '',
  reviewed_by text not null default '',
  reviewed_at timestamptz,
  reject_reason text not null default '',
  discord_message_id text not null default '',
  post_error text not null default ''
);

-- Only one settle-up can wait for the organizer at a time.
create unique index if not exists settlements_one_waiting
  on public.settlements ((status)) where status = 'waiting';

-- 5. One row per agent call: speed, tokens, and the daily spending cap.
create table if not exists public.agent_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  model text not null default '',
  ms int not null default 0,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  ok boolean not null default true,
  status text not null default '',
  dry_run boolean not null default false,
  error text not null default ''
);

-- Security rules: row-level security on every table, nothing granted by default, then exactly what the site needs.
alter table public.members enable row level security;
alter table public.expenses enable row level security;
alter table public.chat_turns enable row level security;
alter table public.settlements enable row level security;
alter table public.agent_runs enable row level security;

revoke all on public.members, public.expenses, public.chat_turns, public.settlements, public.agent_runs from anon, authenticated;

-- Members: anyone can read the group.
create policy "Anyone reads the group" on public.members for select to anon, authenticated using (true);
grant select (id, name, nicknames, is_organizer, sort) on public.members to anon, authenticated;

-- Expenses: visitors see the ledger (logged and held); the signed-in organizer sees everything.
create policy "Anyone reads the ledger" on public.expenses for select to anon
  using (status in ('logged', 'held'));
create policy "Organizer reads all expenses" on public.expenses for select to authenticated using (true);
grant select (id, created_at, updated_at, status, status_reason, description, payer_id, amount, currency,
  expense_date, rate, rate_date, usd_cents, split, flags, agent_notes) on public.expenses to anon;
grant select on public.expenses to authenticated;

-- Settle-ups: visitors see the status and the text; the organizer sees everything.
create policy "Anyone reads settle-ups" on public.settlements for select to anon using (true);
create policy "Organizer reads settle-ups" on public.settlements for select to authenticated using (true);
grant select (id, created_at, status, transfers, balances, expense_count, total_cents, draft_text, final_text,
  reviewed_at, reject_reason) on public.settlements to anon;
grant select on public.settlements to authenticated;

-- Chat turns and agent runs: the organizer only (visitors never read other people's chats).
create policy "Organizer reads chats" on public.chat_turns for select to authenticated using (true);
grant select on public.chat_turns to authenticated;
create policy "Organizer reads runs" on public.agent_runs for select to authenticated using (true);
grant select on public.agent_runs to authenticated;

-- The Edge Functions use the secret key (service_role).
grant select, insert, update, delete on public.members, public.expenses, public.chat_turns,
  public.settlements, public.agent_runs to service_role;
grant usage, select on all sequences in schema public to service_role;

-- The made-up demo group. Alex is the trip organizer.
insert into public.members (id, name, nicknames, is_organizer, sort) values
  ('ALEX', 'Alex', 'al', true, 1),
  ('JAE', 'Jae', 'jaehyun, j', false, 2),
  ('MIN', 'Min', 'minji', false, 3),
  ('PRIYA', 'Priya', 'pri', false, 4)
on conflict (id) do nothing;
