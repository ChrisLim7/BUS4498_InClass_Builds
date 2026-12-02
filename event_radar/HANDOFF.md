# Handoff notes: Club Event Radar

For my Team Build teammate, Theo (@TheoSainteA). Read this and `AGENTS.md` before you change anything.

## 1. What works now

- **Website (GitHub Pages):** https://chrislim7.github.io/BUS4498_InClass_Builds/event_radar/
- Anyone can paste a club announcement. The AI agent turns it into an event card and checks the posting rules. The post is then published, held for a moderator, refused as "not an event," or refused as a duplicate.
- The list shows published events only, soonest first.
- Flyer photos (JPG or PNG, up to 5 MB) are read by the AI and saved in Supabase Storage. A post with a photo always waits for a moderator.
- A moderator can sign in, see waiting posts with the reason and the original text, and approve or reject them. New sign-ups are turned off.
- Week 10: posts also arrive from our GroupMe group (the `read-channel` reader runs every minute). Before deciding, the agent reads the club list (`clubs` table), the club's upcoming posts (an update replaces the old card), and the lessons moderators wrote (`lessons` table).

## 2. Where things live

- **GitHub repository:** `ChrisLim7/BUS4498_InClass_Builds`, folder `event_radar/`
- **Supabase project:** `event-radar`. Project URL: `https://icjciganfqfobrzentot.supabase.co`
- **Files that matter:**
  - `index.html`, `app.js`, `style.css`, `config.js`: the website. `config.js` holds only the Project URL and the publishable key.
  - `supabase/functions/submit-event/index.ts`: the AI agent (Edge Function), deployed with Verify JWT off.
  - `supabase/migrations/`: the database table, security rules, photo bucket, and moderator rules, one file per stage.
  - `context/posting-rules.md` and `context/campus-places.md`: the rules and places the agent uses. If you change them, change `index.ts` too.

## 3. Secrets

- `ANTHROPIC_API_KEY` is set in Supabase → Edge Functions → Secrets. Only the agent can use it.
- `GROUPME_TOKEN`, `GROUPME_GROUP_ID`, and `GROUPME_BOT_ID` are set there too, for the GroupMe reader.
- You don't need its value, and it never goes in GitHub, the website, or a chat.
- The secret key (`sb_secret_...`) and the database password never go in any file either.

## 4. How to test

Post these on the website (change the date to a day in the next two weeks):

1. `Board Game Guild: Game Night! Thursday, 7 to 10 pm in the University Union, Room 220. Free entry and free pizza while it lasts.` Expected: **Published**, tagged Free and free food. Post it again and the answer is **Already posted**: the database refuses the copy.
2. `Selling my ECON 201 textbook, barely used, $40. DM me if interested!` Expected: **Not posted** (a sale, not an event).
3. `Women in Finance Circle: resume workshop next week! Bring your resume. More details soon.` Expected: **Waiting for a moderator**, asking for the date, start time, and place.

More test posts and expected results are in `test/sample-announcements.md`.

## 5. What's next

- Your task: the Week 10 look already has a "🍕 Free food" chip in the filters above the board. Make it the **"Free food only"** button: label it "🍕 Free food only", and make a second click turn it off and show every event again (`index.html` and `app.js` only; keep every class name and id). Don't touch Supabase.
- Ideas: archive past events every night with a scheduled job (optional stage in `AGENTS.md`), and let moderators edit a card before approving it.
- Free Supabase projects pause after about a week without activity. Open Supabase and click **Restore project** if it pauses.

## 6. How we take turns

1. Tell each other before you start working.
2. Download first: in GitHub Desktop, **Fetch origin**, then **Pull origin**.
3. Upload when you stop: **Commit to main**, then **Push origin**, and send "pushed."
4. Never work in the same repository at the same time.
