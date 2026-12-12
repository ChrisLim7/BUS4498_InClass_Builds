-- Bet log dates use Pacific time. The database runs in UTC, so bets finished after 4 or 5 pm were dated a day late.
alter table public.pi_log alter column bet_date set default ((now() at time zone 'America/Los_Angeles')::date);

create or replace function public.pi_log_finished_bet() returns trigger
language plpgsql security definer set search_path = public as $$
declare p jsonb := coalesce(new.proposal, '{}'::jsonb);
begin
  if new.status in ('settled','called_off') and old.status is distinct from new.status then
    insert into public.pi_log (bet_date, source, bet_id, player_a, player_b, goal, stake, pot, outcome, winner, a_proved, b_proved, note)
    values (
      (coalesce(new.settled_at, now()) at time zone 'America/Los_Angeles')::date, 'app', new.id, new.player_a, new.player_b, new.goal, new.stake,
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

-- Correct the app rows already saved with the UTC date. Bets added by hand keep the date the player picked.
update public.pi_log
set bet_date = (created_at at time zone 'America/Los_Angeles')::date
where source = 'app' and bet_date <> (created_at at time zone 'America/Los_Angeles')::date;
