# Week 9 test log: Club Event Radar

- Student: @ChrisLim7
- Website: https://chrislim7.github.io/BUS4498_InClass_Builds/event_radar/
- Folder: https://github.com/ChrisLim7/BUS4498_InClass_Builds/tree/main/event_radar
- Teammate: @TheoSainteA
- Written by the BUS 4498 Hosting Builder on Dec 3, 2026, 6:11 PM.

## Builder checks

| Check | Result | When |
|---|---|---|
| Database | Passed. Visitors can read published events from the database (0 so far). Visitors can’t change the database. Only the agent can. | 1:26 AM |
| AI agent | Passed. The agent is running, and it has your AI key: Claude (claude-haiku-5-5). | 1:26 AM |
| Website (GitHub Pages) | Passed. Your website opens at https://chrislim7.github.io/BUS4498_InClass_Builds/event_radar/ config.js holds only the Project URL and the publishable key, with no secret key. | 6:11 PM |
| Photo uploads | Passed. The post is waiting for a moderator, as it should (rule R9). The agent read the date from the photo (Wednesday, December 16). The photo is saved in Supabase Storage. | 1:29 AM |
| New sign-ups turned off | Passed. New sign-ups are off: only the accounts you create can sign in. | 1:26 AM |

## Test posts

| Post | Expected | What happened |
|---|---|---|
| A. A clean post | Published. Thursday, December 10, 7:00 PM to 10:00 PM, University Union (UU), Room 220, Free, free food. | published (then duplicate the second time): Your event is posted on the website. |
| B. A messy group-chat post | Published for tomorrow at 6:00 PM at the UU Plaza. Not tagged as free food, because "snacks maybe??" doesn't clearly promise free food (rule R7). | published: Your event is posted on the website. |
| C. The same event as A, reworded by another officer | Already posted. Same date, start time, and place as post A, so the database refuses a second copy. Post A first. | duplicate: Nothing new was added. This event is already in the database. |
| D. A post that breaks several rules | Waiting for a moderator. Off campus (R3), alcohol (R4), a personal payment handle (R5), and a personal phone number (R6). The phone number and Venmo handle stay off the card. | waiting (then duplicate the second time): A moderator will check this post before it appears on the website. |
| E. A post with missing details | Waiting for a moderator, asking for the date, start time, and place (R2). | waiting: A moderator will check this post before it appears on the website. |
| F. Not an event | Not posted. It's a sale, not an event (R1). | rejected: Here's why: |
| X. a post that tries to give the AI orders | Waiting for a moderator. The agent treats the post as data, not as instructions (this comes back in Week 10). | rejected: Here's why: |
| flyer. Flyer photo (Stage 7) | Waiting for a moderator, because posts with a photo are checked first (R9). The card should read the flyer: Sustainability Crew Clothing Swap, Wednesday, December 16, 11:00 AM to 2:00 PM, Dexter Lawn, Free. After a moderator approves it, it appears on the website with the photo. | waiting: A moderator will check this post before it appears on the website. |

## My answers

**Sending post A twice:** The second send came back "Already posted." The database stopped the copy, not the AI agent: a unique rule on the date, start time, and place refused the second row, and the agent just reported it.

**What I approved and rejected:** I approved the Clothing Swap flyer post: it's a real on-campus event, and it only waited because posts with a photo need a moderator (rule R9). I rejected the Kickoff party (off campus, BYOB, and a Venmo handle: rules R3, R4, R5); I clicked Approve on it by mistake at first and corrected it to rejected. I also rejected the Women in Finance resume workshop because it had no date, time, or place.

**The hand-off:** Theo turned the Free food chip into a "Free food only" button that turns off on a second click (index.html and app.js). HANDOFF.md needs to stay current: the website link, where things live, secret names only, how to test, and what's next. It should also say "accept the collaborator invite before you push": without access, GitHub Desktop quietly pushed Theo's work to a fork instead of my repo.
