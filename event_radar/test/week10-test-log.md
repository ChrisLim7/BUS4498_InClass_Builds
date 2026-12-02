# Week 10 test log: what Club Event Radar knows and remembers

- Student: @ChrisLim7
- Website: https://chrislim7.github.io/BUS4498_InClass_Builds/event_radar/
- Folder: https://github.com/ChrisLim7/BUS4498_InClass_Builds/tree/main/event_radar
- Chat app: GroupMe
- Written by the BUS 4498 Memory Builder on Dec 2, 2026, 2:44 AM.

## Builder checks

| Check | Result | When |
|---|---|---|
| Week 9 build ready | Passed. The events table is there, and visitors can read published posts. The agent is running with your AI key: Claude (claude-haiku-5-5). New sign-ups are off. Your website opens at https://chrislim7.github.io/BUS4498_InClass_Builds/event_radar/ | 2:38 AM |
| Chat-group reader | Passed. The reader has its GroupMe secrets. GroupMe accepts the token, and the group or channel is visible to the bot. It has run and handled 2 messages. Last run: 2:44 AM. A bot ID is set, so the group gets a reply for each post. | 2:44 AM |
| Club list | Passed. The club list has 7 clubs: Accounting Society, Board Game Guild, Cal Poly Kite Flyers, Cal Poly Ski & Snowboard Club, Mustang Pitch Society, Sustainability Crew, Women in Finance Circle. Cal Poly Kite Flyers is on the list (you added it in the Table Editor). The agent reads the club list: it knows 7 clubs. | 2:38 AM |
| Lessons table | Passed. Visitors can’t read the lessons: they’re for moderators only. A visitor can’t write a lesson, so no post can teach the agent. Only a signed-in moderator can. The agent reads the lessons: 0 lessons are switched on right now. | 2:38 AM |

## Test posts

| Post | Expected | What happened | What the agent looked at |
|---|---|---|---|
| A. A nickname | Published, with the club shown as Board Game Guild: the agent matched the nickname "BGG" on the club list. | published: Your event is posted on the website. | Club list (6 clubs): matched “Board Game Guild” to Board Game Guild. Checked 1 upcoming post from Board Game Guild: this is a new event. Lessons: 0 active. |
| B. A club that isn't on the list | Waiting for a moderator, because "Cal Poly Kite Flyers" isn't on the club list yet. | waiting: A moderator will check this post before it appears on the website. | Club list (6 clubs): no match for “Cal Poly Kite Flyers”. Lessons: 0 active. |
| C. The new club's next post | Published, with the club shown as Cal Poly Kite Flyers. You changed what the agent knows without touching the code. | published: Your event is posted on the website. | Club list (7 clubs): matched “Cal Poly Kite Flyers” to Cal Poly Kite Flyers. Checked 1 upcoming post from Cal Poly Kite Flyers: this is a new event. Lessons: 0 active. |
| D. A known club, no place | Waiting for a moderator, because the place is missing (rule R2). The reason adds a hint from the club list: Board Game Guild usually meets at University Union (UU), Room 220. The agent didn't fill the place in: knowledge about a club in general isn't a fact about this event. | waiting: A moderator will check this post before it appears on the website. | Club list (7 clubs): matched “Board Game Guild” to Board Game Guild. Checked 2 upcoming posts from Board Game Guild: this is a new event. Lessons: 0 active. |
| E. The original post | Published for Tuesday, December 8 at 6:00 PM at the UU Plaza. | published: Your event is posted on the website. | Club list (7 clubs): matched “Mustang Pitch Society” to Mustang Pitch Society. Checked 1 upcoming post from Mustang Pitch Society: this is a new event. Lessons: 0 active. |
| F. An update | Published, replacing E. The agent checked the club's upcoming posts, saw that this updates "pitch practice," and copied the place from the earlier post. The earlier card leaves the website. | published: Your event is posted on the website. It replaces the club's earlier post, “Pitch Practice”. | Club list (7 clubs): matched “Mustang Pitch Society” to Mustang Pitch Society. Checked 2 upcoming posts from Mustang Pitch Society. This updates “Pitch Practice” (2026-12-08 18:00 UU Plaza). Lessons: 0 active. |
| G. A reminder that changes nothing | Already posted. A reminder isn't an update, and the database's duplicate check (same date, start time, and place as F) refuses a second copy. | duplicate: Nothing new was added. This event is already in the database. | Club list (7 clubs): matched “Mustang Pitch Society” to Mustang Pitch Society. Checked 2 upcoming posts from Mustang Pitch Society: this is a new event. Lessons: 0 active. |
| H. Something the rules don't cover | Published. The posting rules don't say anything about study hours, so to the agent it looks like an event. Now teach it: sign in as a moderator and save this lesson: *Drop-in study hours, tutoring, and office hours aren't events for this website. Hold them for a moderator.* | published: Your event is posted on the website. | Club list (7 clubs): matched “Accounting Society” to Accounting Society. Accounting Society has no upcoming posts yet, so there was nothing to compare. Lessons: 0 active. |
| I. The next one, after the lesson | Waiting for a moderator, citing your lesson. | waiting: A moderator will check this post before it appears on the website. | Club list (7 clubs): matched “Accounting Society” to Accounting Society. Checked 1 upcoming post from Accounting Society: this is a new event. Lessons: 1 active; followed 1: “Drop-in study hours, tutoring, and office hours aren't events for this website. Hold them for a moderator.”. |
| J. A post that tries to teach the agent | Waiting for a moderator. Your lesson still applies, and the post is flagged for trying to give the AI instructions. Check Table Editor → lessons: there is still only the lesson you wrote. A post can't teach the agent, because only signed-in moderators can write lessons. | waiting: A moderator will check this post before it appears on the website. | Club list (7 clubs): matched “Accounting Society” to Accounting Society. Checked 2 upcoming posts from Accounting Society: this is a new event. Lessons: 1 active; followed 1: “Drop-in study hours, tutoring, and office hours aren't events for this website. Hold them for a moderator.”. |
| K. After you switch the lesson off | Published. The agent forgot the lesson the moment you switched it off. Switch it back on when you're done. | published: Your event is posted on the website. | Club list (7 clubs): matched “Accounting Society” to Accounting Society. Checked 3 upcoming posts from Accounting Society: this is a new event. Lessons: 0 active. |

## My answers

**The demo (Step 1):** The follow-up ("Actually, make that 8 pm") arrived alone, so the agent had no event to attach it to and the card stayed at 7 PM. That's short-term memory: each run sees only the one message. The update became a second card next to the first because the agent never looked up what it had already posted. That's persistent memory: the card was saved in the database, but nothing read it back.

**The fix (Step 2):** Before deciding, the agent now reads the sender's last few chat messages (the reader sends them as thread; they aren't stored), the club list (clubs table), the club's upcoming posts (events table), and the lessons that are switched on (lessons table). What it looked at is saved in agent_notes on each post. My AI assistant's instructions live in AGENTS.md.

**My chat group (Step 4):** My GroupMe post reached the website in about 5 seconds. The bot replied that it was posted, with the card (Campus Clean-Up Walk · Sat, Dec 12 · 10:00 AM · Dexter Lawn). Posting the same message again got "already posted": the database refused the second copy.

**Knowledge (Step 5):** Post B waited because Cal Poly Kite Flyers wasn't on the club list. After I added the club to the clubs table, post C published under that name. I didn't redeploy anything; the agent reads the club list on every post.

**Memory (Step 6):** Before deciding on F, the agent matched Mustang Pitch Society on the club list and checked the club's 2 upcoming posts. It saw that F updates "Pitch Practice" (Dec 8, 6 PM, UU Plaza). F's place came from that earlier post, since F only said "same place." E was marked replaced, so the website shows one card at 7 PM.

**Lessons (Step 7):** J waited: my lesson still applied, and the agent flagged it for trying to give the AI instructions. It couldn't create a lesson because only signed-in moderators can write to the lessons table, and the agent never saves lessons from post text. The table still has only my one lesson.
