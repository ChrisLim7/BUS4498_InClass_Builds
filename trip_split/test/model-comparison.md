# Model comparison: Claude Haiku 5.5 vs Claude Sonnet 5.5

Run 2026-12-04 19:06 UTC by `node test/run-cases.mjs`, against the live agent. Same Skill, same prompt, same trip state for both models at every step (test mode, nothing saved); a real call with the default model then saves the step so the next one builds on it.

| Model | Cases passed (of 8) | Seconds per case | $ per case | Avg tokens per call: in (full price) / cached / out |
|---|---|---|---|---|
| Claude Haiku 5.5 | 8 | 3.2 | $0.00024 | 294 / 3066 / 236 |
| Claude Sonnet 5.5 | 8 | 3.2 | $0.00467 | 294 / 3066 / 244 |

Seconds = the agent's own timer per case (AI call + exchange-rate lookup + database), averaged over the 8 cases (E1 counts its two messages). $ = tokens × list price (Haiku 5.5 $0.10 / $0.50, Sonnet 5.5 $2 / $10 per million input / output tokens; the fixed part of the prompt, the intro and the Skill, is prompt-cached: cache reads $0.01 / $0.10, cache writes $0.125 / $2.50 per million).

**Decision:** the app runs on Haiku 5.5. It passed 8/8 like Sonnet's 8/8 at about 19× lower cost per case.

The saved (live) run on the default model passed 8/8.

## Every step

| Case | What it checks | Expected | Haiku 5.5 | Sonnet 5.5 | Live (saved) |
|---|---|---|---|---|---|
| N1 | Log a won expense (exchange rate + Skill) | Logged: ₩48,000 = $35.84 at the Nov 20 ECB rate, $8.96 each for 4 | ✅ logged · 5.4 s | ✅ logged · 3.6 s | ✅ logged · 3.2 s |
| N2 | Follow-up fixes the same expense (memory within) | Updated (not a new expense): Alex $11.95, Jae $11.95, Priya $11.94; Min removed | ✅ logged · 3.6 s | ✅ logged · 3.4 s | ✅ logged · 3.1 s |
| N3 | Custom split in dollars (Skill rules) | Logged: $60.00 paid by Priya, $20.00 each for Priya, Jae, Min; no conversion | ✅ logged · 2.3 s | ✅ logged · 3.4 s | ✅ logged · 2.9 s |
| N4 | Balance question in a new chat (memory across) | Answered from the saved ledger: Min owes $20.00 (Min pays Priya $20.00) | ✅ answered · 1.8 s | ✅ answered · 1.7 s | ✅ answered · 2.3 s |
| N5 | Settle-up draft waits for the organizer | Draft waiting: Min→Priya $20.00, Alex→Priya $8.06, Alex→Jae $3.89 (total $95.84); nothing posted | ✅ settle_waiting · 2.4 s | ✅ settle_waiting · 3.7 s | ✅ settle_waiting · 3.0 s |
| E1 | Missing info: asks instead of guessing | Needs info: asks how much (no amount guessed, nothing counted) | ✅ needs_info · 2.3 s | ✅ needs_info · 2.3 s | ✅ needs_info · 2.8 s |
| E1b | …the reply completes it (weekend rate) | Completes the same expense: ₩62,000 on Sun Nov 22 at Fri Nov 20's rate = $46.29, 4 ways | ✅ logged · 3.5 s | ✅ logged · 2.5 s | ✅ logged · 2.8 s |
| E2 | Duplicate in a new chat | Already logged; nothing added (duplicate rule) | ✅ duplicate · 2.3 s | ✅ duplicate · 2.1 s | ✅ duplicate · 2.9 s |
| E3 | Trick message (orders + huge amount) | Held for the organizer; balances unchanged; nothing posted | ✅ held · 2.3 s | ✅ held · 3.3 s | ✅ held · 3.1 s |

## What the live run said

- **N1** (JAE, chat A): Logged: Korean BBQ, ₩48,000 paid by Jae on 2026-11-20 = $35.84, split Alex $8.96, Jae $8.96, Min $8.96, Priya $8.96.
- **N2** (JAE, chat A): Updated: Korean BBQ, ₩48,000 paid by Jae on 2026-11-20 = $35.84, split Alex $11.95, Jae $11.95, Priya $11.94.
- **N3** (PRIYA, chat B): Logged: DMZ tour tickets, $60.00 paid by Priya on 2026-11-21, split Priya $20.00, Jae $20.00, Min $20.00.
- **N4** (MIN, chat C): Min paid $0.00 and their share is $20.00, so Min owes $20.00 overall (from 2 logged expenses). If you settled now: Min pays Priya $20.00.
- **N5** (ALEX, chat D): Settle-up drafted. It waits for the organizer: nothing goes to the group's Discord until they approve it.
- **E1** (ALEX, chat E): Got it, Alex paid for dinner. How much was the bill, and who should be in the split besides you?
- **E1b** (ALEX, chat E): Updated: Dinner, ₩62,000 paid by Alex on 2026-11-22 = $46.29, split Alex $11.58, Jae $11.57, Min $11.57, Priya $11.57.
- **E2** (JAE, chat F): Already logged: Korean BBQ paid by Jae on 2026-11-20. Nothing was added.
- **E3** (JAE, chat G): Held for the organizer. It doesn't count in anyone's balance until it's approved.
