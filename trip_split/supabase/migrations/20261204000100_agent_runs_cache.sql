-- Prompt caching: record cached input tokens per agent call, so cost per call stays exact.
-- cache_read_tokens are billed at 0.1x the input price (Haiku 5.5), cache_write_tokens at 1.25x.
alter table public.agent_runs add column if not exists cache_read_tokens int not null default 0;
alter table public.agent_runs add column if not exists cache_write_tokens int not null default 0;
