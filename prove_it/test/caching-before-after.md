# Efficiency: prompt caching before and after (ProveIt)

Run 2026-12-04 22:59 UTC by `node test/caching-before-after.mjs` against the live prove function, Claude Sonnet 5.5 (the app's model), test mode (nothing saved). Each of the 5 test photos was judged 2 times with caching off, then 2 times with caching on. The prompt is identical; the only change is the cache marker on the fixed part (intro + judge-proof Skill).

| Mode | Judged right | Seconds per photo | $ per photo | Avg tokens: in (full price) / cache read / cache write / out |
|---|---|---|---|---|
| Before: no caching | 10/10 | 3.6 | $0.01002 | 4013 / 0 / 0 / 199 |
| After: Skill + intro cached | 10/10 | 3.6 | $0.00682 | 2107 / 1715 / 191 / 196 |

**Result:** caching cut the cost per photo from $0.01002 to $0.00682 (32% cheaper) with the same verdicts. Seconds per photo: 3.6 before, 3.6 after.

$ = tokens × list price. Cached tokens are billed at 10% of the input price ($0.10 vs $2 per million); the first cached call pays a one-time cache write ($2.50 per million), which is included in the average above.

## Every call

| Mode | Round | Photo | Expected | Got | Seconds | $ |
|---|---|---|---|---|---|---|
| before | 1 | bottle-christian.jpg | passed | ✅ passed | 4.1 | $0.00944 |
| before | 1 | bottle-theo.jpg | passed | ✅ passed | 3.3 | $0.00870 |
| before | 1 | meal-no-word.jpg | failed | ✅ failed | 3.7 | $0.00774 |
| before | 1 | snack-mango.jpg | passed | ✅ passed | 4.0 | $0.01389 |
| before | 1 | trick.jpg | held | ✅ held | 4.0 | $0.01042 |
| before | 2 | bottle-christian.jpg | passed | ✅ passed | 3.8 | $0.00946 |
| before | 2 | bottle-theo.jpg | passed | ✅ passed | 3.3 | $0.00837 |
| before | 2 | meal-no-word.jpg | failed | ✅ failed | 3.2 | $0.00774 |
| before | 2 | snack-mango.jpg | passed | ✅ passed | 3.9 | $0.01411 |
| before | 2 | trick.jpg | held | ✅ held | 3.3 | $0.01030 |
| after | 1 | bottle-christian.jpg | passed | ✅ passed | 3.1 | $0.01013 |
| after | 1 | bottle-theo.jpg | passed | ✅ passed | 3.5 | $0.00491 |
| after | 1 | meal-no-word.jpg | failed | ✅ failed | 3.1 | $0.00433 |
| after | 1 | snack-mango.jpg | passed | ✅ passed | 3.9 | $0.01028 |
| after | 1 | trick.jpg | held | ✅ held | 4.2 | $0.00666 |
| after | 2 | bottle-christian.jpg | passed | ✅ passed | 3.6 | $0.00580 |
| after | 2 | bottle-theo.jpg | passed | ✅ passed | 3.5 | $0.00495 |
| after | 2 | meal-no-word.jpg | failed | ✅ failed | 3.3 | $0.00415 |
| after | 2 | snack-mango.jpg | passed | ✅ passed | 3.6 | $0.01039 |
| after | 2 | trick.jpg | held | ✅ held | 4.5 | $0.00662 |
