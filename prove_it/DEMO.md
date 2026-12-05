# ProveIt: demo script and answers

Demo: Fri Dec 4, 3:00 PM. Open the app on a phone and a laptop before you start. Reset the demo first (Demo tools → Reset → type `RESET`).

## Q1. What problem, for whom?
Friends make bets all the time ("I'll hit the gym tomorrow, $10 says you won't") and then nobody keeps track, nobody can prove anything, and someone ends up arguing or not paying. ProveIt is for **pairs of friends who motivate each other with small bets**. It holds the stakes, checks the proof, and settles it so it's fair and nobody has to chase anyone.

## Q2. Which tasks, and who does each?
- **AI:** looks at each proof photo and decides if it shows the goal done, and checks the bet's proof: it reads the code word, or, for a **Photo must show** bet, identifies the item by sight (for example "a water bottle", not a word naming it), and flags fakes or tricks. That's the judgment call a friend would otherwise argue about.
- **Code:** everything that must be exact: holding stakes, deadlines, reused-photo fingerprints (exact and look-alike), the final pass rule, payouts, rollover, the ledger.
- **People:** the friend reviews anything the AI isn't sure about and approves every payout. Nothing moves without them.
- **External tool:** Discord posts the approved result to the group.
- **What it doesn't do:** hold real money, or decide disputes by itself. If the friend rejects the results, the bet is called off and both stakes are refunded.

## Q3. Live run (about 3 minutes)
1. **Christian (laptop):** New bet: `Finish a full water bottle` (or anything you can do on stage), stake 10, **2 minutes (test)**. Ask the audience for a code word and type it in. Create.
2. **Theo (phone):** You are Theo → **Accept & stake 10**. Point out: both at 90, pot 20, clock running.
3. **Christian:** write the code word on paper, take a photo with the phone (finished bottle + paper), **Send proof**. Show **Passed** and open **What the AI looked at** (Skill, code-word check).
4. **Theo:** send a photo **without** the code word → **Failed**, with the reason. (Shows the AI isn't just saying yes.)
5. Click **End now (test)** → **Check results**. Show that nothing has moved: as Christian the panel says Theo approves. Switch to **Theo**, edit the message, **Approve & settle**.
6. Show Christian at **110**, Theo at **90**, and the post in Discord **#settle-up**.
- If time: show the reused-photo block (send Christian's photo, or the edited copy, again in a new bet) or the trick note (**Held for friend**).
- **Backup:** if the network or AI fails, play the screen recording, and walk through `test/model-comparison.md`.

## Q4. Which model, and why?
See `test/model-comparison.md` (Sonnet 5.5 vs Haiku 5.5 on every photo in the 8 cases, same Skill and prompt). We picked **Sonnet 5.5**: Haiku is cheaper, but it read the clear, empty water bottle as full and failed a real proof. A wrong "failed" costs a friend their stake, so accuracy wins over a fraction of a cent. The AI runs at **effort low**, because one photo needs one clear decision, not long reasoning.
- **Bonus (efficiency, before/after):** the intro and the Skill are the same on every call, so we turned on **prompt caching**. Measured on ProveIt itself (`test/caching-before-after.md`, Sonnet 5.5, 5 photos × 2 rounds each way): **$0.0100 → $0.0068 per photo, 32% cheaper**, same verdicts (10/10 both ways), same speed (3.6 s).

## Q5. Is it better than doing it by hand?
- By hand: text the photo, the friend looks, argue about whether it counts, someone remembers who owes what, Venmo later. Timed once: **[fill in: seconds to settle one bet by hand]**.
- ProveIt: a few seconds per photo, and **fractions of a cent per photo** (see the table). Plus things a person can't do quickly: catching a photo (or an edited copy of it) reused from weeks ago, and keeping a running rollover pot.

## Q6. Limits (say these before anyone asks)
- The reused-photo check catches exact and look-alike copies (re-saved, resized, lightly cropped), but not a heavy crop or a new shot of the same scene; the code word is the main protection against old photos.
- **You are** is a picker, not real sign-in.
- An AI can be fooled by a well-staged photo, so a person approves every payout.
- Play credits only; real money would need gambling and money-transmission compliance. (Pact/GymPact's 2017 FTC settlement is why a person approves payouts.)
- Photos are in a public bucket with random names.

## Defense: likely questions
- **"Isn't this just Splitwise / existing bet apps?"** Splitwise splits bills; it doesn't verify anything. Friend-bet apps exist (Friendzbet, betU), but ProveIt's point is **proof**: a code word in the photo, an AI judge, an exact + look-alike fingerprint check, and the loser approving the payout.
- **"What if the AI is wrong?"** It can't move credits. A wrong pass still needs the loser to approve; a wrong fail can be retried until the deadline; anything unsure is held for the friend.
- **"Prompt injection?"** Text in the photo or note that gives orders sets a flag, and code holds the photo for the friend (E3). The AI's output is only a JSON verdict; it has no tools.
- **"Where's memory?"** Within a bet: earlier attempts and their reasons go into the prompt (E1). Across bets: balances, the rollover pot (N5), every photo's fingerprints (E2), and the **Bet log**, which keeps every finished bet (plus past bets added by hand) and drives the levels, streaks and badges.
- **"Where's the Skill?"** `agent/skills/judge-proof/SKILL.md`, from the Skill Builder. It's loaded on every photo, and each verdict shows "Skill: judge-proof". The health check (`GET /functions/v1/prove`) confirms the deployed copy matches the file.
- **"What does it cost?"** Every AI call is logged in `pi_runs` with tokens and time; see the comparison table. About $0.0068 per photo with caching.
- **"Who can change or erase the memory?"** Demo reset clears bets, photos and credits. The bet log can only be added to from the page (no edits or deletes); only the database owner can remove rows. Photo fingerprints are erased only by a reset.
- **"What if Discord is down?"** The approval still settles the credits, and the bet card shows **Not posted** with the error instead of failing silently.
- **"Someone floods the site?"** The prove function has a daily cap on AI calls (200 by default), every call is logged, and the API key lives only in Supabase Secrets.
- **"Run something we didn't rehearse."** Let them pick a goal and code word, take the photo on the spot.
