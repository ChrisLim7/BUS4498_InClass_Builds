-- ProveIt: optional "must show" item per bet. The AI must identify this thing in the proof photo by sight
-- (for example "an empty water bottle"), on top of the written code word. Empty = no extra item.
alter table public.pi_bets add column if not exists must_show text not null default '';
alter table public.pi_bets drop constraint if exists pi_bets_must_show_len;
alter table public.pi_bets add constraint pi_bets_must_show_len check (char_length(must_show) <= 80);
