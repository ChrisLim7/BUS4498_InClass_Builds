# ProveIt: 10-minute demo script

**C** = Christian (laptop, drives) · **T** = Theo (phone, plays Theo). Swap who talks at 5:30.
**Before 3:00:** Demo tools → Reset (type `RESET`). Laptop as **Christian**, phone as **Theo**. Discord **#settle-up** open in a tab. Water bottle, paper, marker ready. Backup video queued.

---

### 0:00 · The problem (C, 1 min)
> "Friends bet each other all the time: 'I'll finish my water today, 10 bucks says you won't.' Then nobody can prove it, nobody tracks it, and someone argues or doesn't pay. ProveIt is for pairs of friends who push each other with small bets. It holds the stakes, checks the proof, and settles it fairly."

### 1:00 · Who does what (T, 1 min)
Scroll to **How it works**.
> "Three stages. The **AI** does one judgment call: does this photo show the goal done, with the code word in it? **Code** does everything that must be exact: stakes, deadlines, reused-photo checks, payouts. A **person**, the friend who'd lose, approves every payout. **Discord** posts the result. What it deliberately doesn't do: handle real money, or decide a payout on its own."

### 2:00 · Live run (C + T, 4 min) ← most of the points
1. **C:** In **New bet**, click the **Finish a full water bottle** tile, tap the **10** coin, pick **2 min · test**. *"Class, give us a code word."* Type it in, then **Create bet & stake**.
   > "Look at the challenge ticket: the pot, the goal, and the code word that has to be in the photo."
2. **T (phone):** **Accept & stake 10**.
   > "We're both at 90. The pot is 20 and the clock is running."
3. **C:** Write the code word on paper, finish the bottle, take the photo, **Send proof**. It shows **Passed**. Open **What the AI looked at**.
   > "There's our **Skill**, judge-proof, loaded for every photo. And the code double-checks the code word itself."
4. **T:** Send a photo **without** the code word. It shows **Failed**, with the reason.
   > "It doesn't just say yes. And if I retry, it reads my earlier attempt. That's **memory within** the bet."
5. **C:** **End now (test)**, then **Check results**.
   > "Code drafted it: Christian wins 20. Nothing has moved. I can't approve my own win."
6. **T:** Edit the message, then **Approve & settle**. Switch to the Discord tab and show the post.
   > "That's the **human checkpoint**, and Discord is our **external tool**."
7. **C:** Scroll to **The rivalry** and the **Bet log**.
   > "110 to 90. XP, the streak and the badges update. The bet is saved in the log for good. That's **memory across** sessions, along with the rollover pot and photo fingerprints. Send an old photo again and it's blocked in under a second, even an edited copy."

### 6:00 · Model + efficiency (T, 2 min)
Open `test/model-comparison.md`, then `test/caching-before-after.md`.
> "We ran all 8 test cases on two models. Sonnet judged **7 of 7** photos right; Haiku got **5 of 7**, because it called an empty bottle full. Haiku is about 16× cheaper, but a wrong 'failed' costs a friend their stake, so we use Sonnet. About **3.6 seconds** a photo."
> "Then we made it cheaper. Prompt caching on the Skill took a photo from **$0.0100 to $0.0068**, **32% cheaper**, with the same answers."
> "By hand, settling one bet took us **[YOUR TIMED SECONDS]**: texting photos back and forth, arguing, doing the math. ProveIt takes seconds and under a cent."

### 8:00 · Limits (C, 1 min)
> "An AI can be fooled by a staged photo, so a person approves every payout. The reuse check catches copies but not a brand-new photo of an old scene; the code word changes every bet for that reason. The 'You are' picker isn't real sign-in, and it's play credits only. Real money would mean gambling law. Next we'd add real accounts and photo timestamps."

### 9:00 · Questions (both)
Answers are in `DEMO.md` → *Defense*. If they ask for something unrehearsed, let them pick the goal and the code word.

**If anything breaks:** *"We'll switch to our recording,"* play the video, then show the two test tables. Don't debug live.
