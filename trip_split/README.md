# TripSplit

A group-trip expense agent. Friends drop the same messy messages they'd send the group chat ("paid 48,000 won for korean bbq on Nov 20, split with everyone"). TripSplit works out who paid and who's in, converts the currency at that day's real exchange rate, keeps one shared ledger, and drafts the settle-up. Nothing reaches the group until the organizer approves it.

- **Live app:** https://chrislim7.github.io/BUS4498_InClass_Builds/trip_split/
- **How to test it (8 cases):** [HANDOFF.md](HANDOFF.md)
- **Model comparison:** [test/model-comparison.md](test/model-comparison.md)
- BUS 4498 Final Team Build, Fall 2026: Christian Lim and Theo.

## The problem and the user

**The user:** the friend who becomes the group's banker on a trip abroad (our example is a Seoul trip during a semester in Korea).
**Today, without TripSplit:** they scroll the group chat for "I paid for…" messages, Google the won-to-dollar rate for each day, do the split math on a phone calculator, type each item into Splitwise or Notes, and then send awkward pay-me-back messages. Mistakes are easy to make: the wrong day's rate, someone who didn't come still counted, or the same dinner logged twice.

## What the agent does, and who does each part

| Task | Who does it |
|---|---|
| Read a messy message and decide what it is (new expense, fix to an earlier one, balance question, settle-up, not an expense), who paid, and who's in the split | **AI** (Claude Haiku 5.5), following the Skill |
| Look up the exchange rate for the expense date | **External tool:** Frankfurter (European Central Bank rates) |
| Convert to dollars, split to the cent, compute balances and who pays whom | **Fixed code** (integer cents; the AI never does arithmetic) |
| Decide the status: logged, needs info, held, or duplicate | **Fixed rules** in code (missing fields, unknown person, $300 or more, instructions in the message, odd dates, or the same payer + amount + currency + date) |
| Approve, edit or reject the settle-up and any held expense | **A person** (the organizer, signed in) |
| Post the approved settle-up to the group's Discord | **External tool:** Discord webhook, only after approval |

**What it deliberately doesn't do:** move money. It never sends payment requests, never stores Venmo or Zelle handles, and never posts anything on its own.

## How it works

```
Website (GitHub Pages)  →  agent Edge Function  →  Claude (one structured-JSON call per message)
   chat, ledger,            loads the Skill,         └→ Frankfurter rate → code does the cents, split, status
   balances, organizer      chat memory, ledger      └→ saves to Postgres (Supabase)
        │
        └── organizer  →  review Edge Function  →  approve / edit / reject  →  Discord webhook
```

- **Frontend:** `index.html`, `style.css`, `app.js` and `config.js` (the project URL and the publishable key only). Plain scripts plus supabase-js. The site only reads; every write goes through an Edge Function.
- **Backend:** Supabase project `trip-split`.
  - `supabase/functions/agent/`: one call per chat message.
  - `supabase/functions/review/`: organizer actions, plus the only Discord post.
  - `supabase/migrations/`: tables, row-level security, and the made-up group (Alex, the organizer; Jae; Min; Priya).
- **The Skill:** `agent/skills/log-trip-expense/SKILL.md`, made with the BUS4498 Skill Builder. The agent reads it on **every** call, and every reply's **What the agent looked at** says so.
  - Edge Function bundles only ship code, so `scripts/sync-skill.mjs` copies SKILL.md into `supabase/functions/agent/skill.ts`, along with its SHA-256.
  - The agent's health check (`GET /functions/v1/agent`) shows `skill_matches_source: true` when the deployed copy matches the file in this repo.
- **Memory:**
  - *Within a session:* the agent reads this chat's earlier messages (`chat_turns`) and this chat's numbered expenses. That's how "actually Min didn't come" fixes the right expense, and how an answer completes an expense that needed info.
  - *Across sessions:* the trip ledger (`expenses`) is saved in Postgres. A new chat, another device or another day sees the same expenses, balances and duplicates.
- **Human checkpoint:** a settle-up is only a draft until the signed-in organizer approves it, can edit the text, or rejects it with a reason.
  - Approval is refused if the ledger changed after the draft was made.
  - Held expenses don't count in any balance until approved.
- **Test mode:** `{"dry_run": true}` decides as usual but saves nothing, and it may pick `claude-haiku-5-5` or `claude-sonnet-5-5`. Every reply includes `ms` and token `usage`, and every call is logged in `agent_runs` (Organizer → **Agent runs**).

## Safety and limits we built in

- **Secrets:** stored only in Supabase Secrets (`ANTHROPIC_API_KEY`, `DISCORD_WEBHOOK_URL`). The repo holds only the publishable key, which row-level security limits to reading the group, the ledger and settle-ups.
- **Messages are data, not instructions:**
  - A message that tries to give orders is held for the organizer.
  - Discord mentions are switched off, so `@everyone` can't ping anyone.
  - User text is shown with `textContent`, never as HTML.
- **Flood guard:** messages can be 1–600 characters, and the agent makes at most 300 calls per 24 hours (`DAILY_LIMIT`).
- **The same expense can't be logged twice.** A unique database index on payer + amount + currency + date backs up the agent's duplicate check.

## Run the tests yourself

From `trip_split/`, after resetting the trip (Organizer → Tools → Reset the demo trip):

```bash
node test/run-cases.mjs
```

The script runs the 8 HANDOFF cases in order against the live agent. Both models answer each step in test mode, then one saved call moves the trip forward. It writes `test/model-comparison.md`. The organizer's approval in N5 is a person's step, so you do that in the app.

## Deploy notes

1. Apply `supabase/migrations/*.sql` to the project.
2. After editing the Skill, run `node scripts/sync-skill.mjs`, then redeploy the `agent` function.
3. Deploy `agent` and `review` with JWT verification off (`supabase/config.toml`). The review function checks the organizer's sign-in itself.
4. Add the secrets `ANTHROPIC_API_KEY` and `DISCORD_WEBHOOK_URL`. Optional: `AI_MODEL` and `DAILY_LIMIT`.
5. Add the organizer as a user in Supabase Auth, and turn off public sign-ups.
