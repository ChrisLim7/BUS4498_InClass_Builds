-- ProveIt: friend bets with photo proof. Play credits only (not real money).
-- The website only reads. Every write goes through the Edge Functions (prove, bets), which use the secret key.
-- Tables are prefixed pi_ because they share a Supabase project with TripSplit.

-- 1. Players (made-up demo pair).
create table if not exists public.pi_players (
  id text primary key,
  name text not null unique,
  sort int not null default 0
);

-- 2. Bets. Status: waiting_friend → live → results (payout drafted, waiting for approval) → settled / called_off.
create table if not exists public.pi_bets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  player_a text not null references public.pi_players(id),   -- made the bet
  player_b text not null references public.pi_players(id),   -- the friend who accepts
  goal text not null,
  code_word text not null,
  stake int not null check (stake between 1 and 100),
  window_minutes int not null,
  rollover_in int not null default 0,
  accepted_at timestamptz,
  deadline timestamptz,
  status text not null default 'waiting_friend'
    check (status in ('waiting_friend', 'live', 'results', 'settled', 'called_off')),
  proposal jsonb,                 -- drafted payout, computed by code
  result_text text not null default '',
  approved_by text not null default '',
  reject_reason text not null default '',
  settled_at timestamptz,
  discord_message_id text not null default '',
  post_error text not null default '',
  check (player_a <> player_b)
);
create index if not exists pi_bets_created on public.pi_bets (created_at desc);

-- 3. Proof photos and the AI's verdict on each.
create table if not exists public.pi_proofs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  bet_id uuid not null references public.pi_bets(id) on delete cascade,
  player_id text not null references public.pi_players(id),
  attempt int not null default 1,
  photo_url text not null default '',
  photo_hash text not null,
  note text not null default '',
  status text not null check (status in ('passed', 'failed', 'held', 'counted', 'not_counted')),
  reasons text[] not null default '{}',
  code_word_read text not null default '',
  agent_notes text[] not null default '{}',
  ai_model text not null default ''
);
-- The same photo can never count twice, in any bet (memory across sessions).
create unique index if not exists pi_proofs_one_photo on public.pi_proofs (photo_hash);
create index if not exists pi_proofs_bet on public.pi_proofs (bet_id, created_at);

-- 4. The credit ledger. A player's balance = sum of their rows. A pair's rollover pot = sum of rows with that pair.
create table if not exists public.pi_ledger (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  player_id text references public.pi_players(id),
  pair text,
  bet_id uuid references public.pi_bets(id) on delete set null,
  amount int not null,
  kind text not null,
  note text not null default '',
  check ((player_id is null) <> (pair is null))
);

-- 5. One row per AI call: speed, tokens and the daily cap.
create table if not exists public.pi_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  model text not null default '',
  ms int not null default 0,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  ok boolean not null default true,
  status text not null default '',
  dry_run boolean not null default false,
  error text not null default ''
);

-- Security: row-level security everywhere, nothing granted by default, then read-only for the site.
alter table public.pi_players enable row level security;
alter table public.pi_bets enable row level security;
alter table public.pi_proofs enable row level security;
alter table public.pi_ledger enable row level security;
alter table public.pi_runs enable row level security;
revoke all on public.pi_players, public.pi_bets, public.pi_proofs, public.pi_ledger, public.pi_runs from anon, authenticated;

create policy "Anyone reads players" on public.pi_players for select to anon, authenticated using (true);
create policy "Anyone reads bets" on public.pi_bets for select to anon, authenticated using (true);
create policy "Anyone reads proofs" on public.pi_proofs for select to anon, authenticated using (true);
create policy "Anyone reads the ledger" on public.pi_ledger for select to anon, authenticated using (true);
create policy "Anyone reads runs" on public.pi_runs for select to anon, authenticated using (true);
grant select on public.pi_players, public.pi_bets, public.pi_proofs, public.pi_ledger, public.pi_runs to anon, authenticated;

grant select, insert, update, delete on public.pi_players, public.pi_bets, public.pi_proofs, public.pi_ledger, public.pi_runs to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Proof photos: a public bucket with unguessable file names. Only the functions upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pi-proofs', 'pi-proofs', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- The demo pair, each with 100 starting credits.
insert into public.pi_players (id, name, sort) values ('CHRISTIAN', 'Christian', 1), ('THEO', 'Theo', 2)
on conflict (id) do nothing;
insert into public.pi_ledger (player_id, amount, kind, note)
select p.id, 100, 'start', 'Starting demo credits'
from public.pi_players p
where not exists (select 1 from public.pi_ledger l where l.player_id = p.id and l.kind = 'start');
