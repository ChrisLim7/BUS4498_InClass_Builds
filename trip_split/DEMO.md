# TripSplit: backup demo script and answers

Use this only if ProveIt isn't ready at the 1:45 PM go/no-go. The trip already holds the full test run (N1 to E3), so you can show everything without resetting.

## Q1. What problem, for whom?
The friend who ends up as the banker on a group trip abroad. Today they scroll the group chat for "I paid for…" messages, look up each day's won-to-dollar rate, do split math on a calculator, and chase people. Mistakes are easy: wrong day's rate, someone counted who didn't come, the same dinner logged twice.

## Q2. Which tasks, and who does each?
- **AI (Haiku 5.5 + the Skill):** reads the messy message and decides what it is, who paid, who's in.
- **External tool:** Frankfurter (ECB exchange rate for that date); Discord for the approved settle-up.
- **Code:** cents, splits, balances, duplicates, hold rules. The AI never does arithmetic.
- **Person:** the organizer approves, edits or rejects every settle-up and held expense.
- **Doesn't do:** move money or post anything by itself.

## Q3. Live run (about 3 minutes)
1. **New chat**, You are **Jae**. Type something new, e.g. `paid 30,000 won for coffee and bingsu today, split with Min and Priya`. Show **Logged**, the rate and the split; open **What the agent looked at** (Skill, rate, memory).
2. Same chat: `actually Alex came too`. Show the same expense updated, not a new one (memory within).
3. **New chat**, You are **Min**: `what do I owe?` Answered from the saved ledger (memory across).
4. **New chat**, You are **Alex**: `settle up`. Show it waits. **Organizer** → sign in → **Waiting for review** → edit → **Approve & post to Discord**. Show the Discord post.
- If time: paste the E3 trick message and show **Held for organizer**.
- Backup: the screen recording and `test/model-comparison.md`.

## Q4. Which model, and why?
Haiku 5.5 vs Sonnet 5.5 on all 8 cases (`test/model-comparison.md`): both passed **8/8** in about **3.2 s** per case; Haiku costs **$0.00024** per case vs Sonnet's **$0.00467**, about 19× less. So Haiku, at effort low.
- **Bonus (prompt caching):** the intro and the Skill are cached. Before caching (`test/model-comparison-before-caching.md`): Haiku $0.00051 and Sonnet $0.0103 per case. After: $0.00024 and $0.00467, roughly **half the cost**, same results.

## Q5. Better than by hand?
Seconds per message and a fraction of a cent, vs looking up a rate and doing the math for each expense. Timed once by hand: **[fill in: seconds to log one won expense by hand]**.

## Q6. Limits
- Made-up group of four; one organizer login.
- Rates are ECB daily rates (weekends use Friday's), not the card's actual rate.
- The duplicate check is payer + amount + currency + date, so two real identical purchases on one day need the organizer.
- An AI can misread a message, which is why anything unusual is held and every settle-up needs approval.

## Defense: likely questions
- **"Isn't this Splitwise?"** Splitwise needs someone to type every expense and pick the rate. TripSplit reads the group-chat message itself, gets the real rate for that date, and asks when info is missing (E1).
- **"Prompt injection?"** A message giving orders is held (E3); Discord mentions are off; the AI only returns JSON.
- **"Where's memory?"** Within a chat: the follow-up fixes the same expense (N2). Across chats: the saved ledger (N4) and duplicate check (E2).
