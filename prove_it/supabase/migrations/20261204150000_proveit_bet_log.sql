-- Permanent bet log: every finished app bet (written by a trigger) plus past bets added by hand.
-- Demo reset never touches this table.
create table if not exists public.pi_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  bet_date date not null default current_date,
  source text not null default 'manual' check (source in ('app','manual')),
  bet_id uuid unique,
  player_a text not null references public.pi_players(id),
  player_b text not null references public.pi_players(id),
  goal text not null check (char_length(goal) between 1 and 120),
  stake integer not null check (stake between 0 and 1000),
  pot integer not null default 0 check (pot between 0 and 100000),
  outcome text not null check (outcome in ('both_done','one_won','both_missed','called_off')),
  winner text references public.pi_players(id),
  a_proved boolean,
  b_proved boolean,
  note text not null default '' check (char_length(note) <= 200),
  check (player_a <> player_b),
  check (winner is null or winner in (player_a, player_b)),
  check (outcome <> 'one_won' or winner is not null)
);

alter table public.pi_log enable row level security;
create policy "Anyone reads the bet log" on public.pi_log for select to anon, authenticated using (true);
-- The page can add past bets by hand, but only as 'manual' rows not tied to an app bet. No update or delete.
create policy "Anyone adds a past bet" on public.pi_log for insert to anon, authenticated
  with check (source = 'manual' and bet_id is null and bet_date <= current_date + 1);
grant select, insert on public.pi_log to anon, authenticated;

create or replace function public.pi_log_finished_bet() returns trigger
language plpgsql security definer set search_path = public as $$
declare p jsonb := coalesce(new.proposal, '{}'::jsonb);
begin
  if new.status in ('settled','called_off') and old.status is distinct from new.status then
    insert into public.pi_log (bet_date, source, bet_id, player_a, player_b, goal, stake, pot, outcome, winner, a_proved, b_proved, note)
    values (
      coalesce(new.settled_at, now())::date, 'app', new.id, new.player_a, new.player_b, new.goal, new.stake,
      coalesce((p->>'total')::int, new.stake * 2 + coalesce(new.rollover_in, 0)),
      case when new.status = 'called_off' then 'called_off' else coalesce(p->>'outcome', 'called_off') end,
      case when new.status = 'settled' and p->>'outcome' = 'one_won' then p->'payouts'->0->>'player' end,
      (p->>'a_ok')::boolean, (p->>'b_ok')::boolean,
      case when new.status = 'called_off' then left(coalesce(new.reject_reason, ''), 200) else '' end
    ) on conflict (bet_id) do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.pi_log_finished_bet() from public, anon, authenticated;

drop trigger if exists pi_bets_log on public.pi_bets;
create trigger pi_bets_log after update of status on public.pi_bets
  for each row execute function public.pi_log_finished_bet();
