# ProveIt

**Bet your friend. Prove it.** Two friends put play credits on a goal ("finish a full water bottle", "gym today"). Each proves it with a photo that shows the bet's code word. An AI judges the photo, the app's code settles the bet, and nothing moves until the friend who'd lose approves.

- Live app: https://chrislim7.github.io/BUS4498_InClass_Builds/prove_it/
- How to test it: [HANDOFF.md](HANDOFF.md) (8 cases) · Demo script and answers: [DEMO.md](DEMO.md)
- Play credits only. No real money is held or paid out.

## The rules
| What happens by the deadline | Result |
|---|---|
| Both prove it | Both get their stake back (plus half of any rollover each) |
| One proves it | They win the whole pot, once the friend who lost approves |
| Nobody proves it | The pot rolls over to this pair's next bet |

Time windows: 2 minutes (test), 1, 12, 24 or 48 hours. Each bet picks one kind of proof under **Prove it with**: a **code word** (random, or picked by the bet maker) that has to be written in the photo, so an old photo from your camera roll doesn't work; or **Photo must show**, a thing the AI has to recognize in the photo by sight (for example "a water bottle"). One of the two is required.

## Who does what
| Task | Done by |
|---|---|
| Decide if a photo shows the goal done, read the code word, spot fakes and tricks | **AI** (Claude Sonnet 5.5, one vision call per photo, following the Skill) |
| Hold stakes, check deadlines, block reused photos (exact SHA-256 fingerprint + look-alike fingerprint), compare the code word, work out payouts and rollover, write the ledger | **Code** (Supabase Edge Functions + Postgres) |
| Review a held photo (Count it / Don't count), approve or reject every payout, edit the results message | **A person** (the friend) |
| Post the approved result | **Discord** webhook (external tool) |

## How it's built
- `index.html`, `style.css`, `app.js`, `config.js`: the website (GitHub Pages). It only reads the database; every change goes through the two functions.
- **Bet log** (`pi_log`): every finished app bet is copied in by a database trigger when it settles or is called off, and past bets can be added by hand from the page (insert-only; no edits or deletes from the page). Demo resets don't touch it. Levels, XP (+20 per goal proven, +30 per bet won), streaks and badges are computed from this log.
- `supabase/functions/prove/`: judges one photo. Code checks first (bet is live, deadline, size, reused photo), then one Claude call with structured JSON output, then code makes the final call: a pass needs the AI's pass **and** the code word **and** no fake or trick flags. The intro and the Skill are prompt-cached.
- `supabase/functions/bets/`: create, accept, end now (test bets), review a held photo, check results, approve (writes the ledger, posts to Discord) or reject (refunds), reset.
- `supabase/migrations/`: tables `pi_players`, `pi_bets`, `pi_proofs`, `pi_ledger`, `pi_runs` (every AI call's tokens, time and cost) and the photo bucket.
- `agent/skills/judge-proof/SKILL.md`: the Skill, made with the BUS4498 Skill Builder. `scripts/sync-skill.mjs` bundles it into the function; `GET /functions/v1/prove` reports whether the deployed copy matches.
- `test/run-cases.mjs`: runs all 8 cases and compares Sonnet 5.5 (the app's model) with Haiku 5.5 (test only) → `test/model-comparison.md`.

Secrets (the Anthropic key and the Discord webhook URL) live only in Supabase Edge Function secrets, never in this repo. The key in `config.js` is Supabase's publishable key, which is meant to be public; row-level security lets it read the `pi_` tables and nothing else.

## Limits
- The reused-photo check catches the exact same file and look-alike copies (re-saved, resized, brightened or lightly cropped). A heavy crop (about 8% or more) or a new shot of the same scene isn't caught, so the code word is still the main defense against old photos.
- **You are** is a picker, not a real sign-in; anyone with the link can act as either player. Fine for a demo, not for real users.
- Photos are in a public storage bucket under unguessable names.
- An AI can be fooled by a well-staged photo. That's why the friend approves every payout and reviews anything the AI isn't sure about.
- Real-money bets would bring gambling and money-transmission rules (not legal advice). Pact (GymPact) settled with the FTC in 2017 over charging users who had met their goals, which is one reason a person approves every payout here.
