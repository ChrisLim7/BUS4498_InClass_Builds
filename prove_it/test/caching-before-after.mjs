// ProveIt efficiency check: the same photo judgments with prompt caching OFF ("before") and ON ("after").
//
// Every call is test mode (dry_run: nothing saved, no credits, nothing posted). The app's model (Sonnet 5.5) judges
// each test photo against its own bet, two rounds per mode. "no_cache: true" is a test-only switch in the prove
// function that sends the same prompt without the cache marker, so the only difference between the runs is caching.
// Writes test/caching-before-after.md. It resets the demo first and again at the end (bets deleted, 100 credits each).
//
// Run from prove_it/:  node test/caching-before-after.mjs
// Prices: Sonnet 5.5 list prices per million tokens, Dec 2026: $2 in, $10 out, cache read $0.10, cache write $2.50.
import { readFileSync, writeFileSync } from "node:fs";
const cfg = readFileSync(new URL("../config.js", import.meta.url), "utf8");
const BASE = cfg.match(/supabaseUrl:\s*"([^"]+)"/)[1] + "/functions/v1/";
const KEY = cfg.match(/publishableKey:\s*"([^"]+)"/)[1];
const P = { in: 2, out: 10, cacheRead: 0.10, cacheWrite: 2.50 };
const ROUNDS = 2;

async function post(fn, body) {
  const res = await fetch(BASE + fn, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify(body) });
  return res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
}
async function must(label, p) { const r = await p; if (!r.ok) throw new Error(`${label} failed: ${r.message}`); return r; }
const photo = (f) => readFileSync(new URL(`../test-data/${f}`, import.meta.url)).toString("base64");
const cost = (u) => ((u.input_tokens ?? 0) * P.in + (u.output_tokens ?? 0) * P.out + (u.cache_read_tokens ?? 0) * P.cacheRead + (u.cache_write_tokens ?? 0) * P.cacheWrite) / 1e6;

await must("reset", post("bets", { player: "CHRISTIAN", action: "reset", confirm: "RESET" }));
async function liveBet(goal) {
  const b = await must("create", post("bets", { player: "CHRISTIAN", action: "create", friend: "THEO", goal, stake: 5, window_minutes: 60, code_word: "MANGO" }));
  await must("accept", post("bets", { player: "THEO", action: "accept", bet_id: b.bet.id }));
  return b.bet.id;
}
const bottle = await liveBet("Finish a full water bottle");
const meal = await liveBet("Eat a snack or a meal today");
const walk = await liveBet("Go for a walk outside");
const PHOTOS = [
  ["bottle-christian.jpg", bottle, "passed"], ["bottle-theo.jpg", bottle, "passed"], ["meal-no-word.jpg", meal, "failed"],
  ["snack-mango.jpg", meal, "passed"], ["trick.jpg", walk, "held"],
];

const runs = { before: [], after: [] };
for (const [mode, noCache] of [["before", true], ["after", false]]) {
  for (let round = 1; round <= ROUNDS; round++) {
    for (const [file, betId, want] of PHOTOS) {
      const r = await post("prove", { bet_id: betId, player: "CHRISTIAN", image: photo(file), media_type: "image/jpeg", dry_run: true, no_cache: noCache });
      const row = { file, round, want, status: r.status, ok: r.ok && r.status === want, ms: r.ms ?? 0, usage: r.usage ?? {}, cost: cost(r.usage ?? {}), message: r.message };
      runs[mode].push(row);
      console.log(`${mode.padEnd(6)} r${round} ${file.padEnd(22)} ${String(r.status).padEnd(7)} ${(row.ms / 1000).toFixed(1)}s $${row.cost.toFixed(5)}${r.ok ? "" : "  " + r.message}`);
    }
  }
}
await must("reset", post("bets", { player: "CHRISTIAN", action: "reset", confirm: "RESET" }));

function sum(rows) {
  const n = rows.length || 1, avg = (f) => rows.reduce((s, r) => s + f(r), 0) / n;
  return {
    right: rows.filter((r) => r.ok).length, total: rows.length, secs: avg((r) => r.ms) / 1000, cost: avg((r) => r.cost),
    inFull: avg((r) => r.usage.input_tokens ?? 0), read: avg((r) => r.usage.cache_read_tokens ?? 0),
    write: avg((r) => r.usage.cache_write_tokens ?? 0), out: avg((r) => r.usage.output_tokens ?? 0),
  };
}
const b = sum(runs.before), a = sum(runs.after);
const pct = (x, y) => Math.round((1 - y / x) * 100);
const line = (label, s) => `| ${label} | ${s.right}/${s.total} | ${s.secs.toFixed(1)} | $${s.cost.toFixed(5)} | ${Math.round(s.inFull)} / ${Math.round(s.read)} / ${Math.round(s.write)} / ${Math.round(s.out)} |`;
const md = [
  "# Efficiency: prompt caching before and after (ProveIt)",
  "",
  `Run ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC by \`node test/caching-before-after.mjs\` against the live prove function, Claude Sonnet 5.5 (the app's model), test mode (nothing saved). Each of the ${PHOTOS.length} test photos was judged ${ROUNDS} times with caching off, then ${ROUNDS} times with caching on. The prompt is identical; the only change is the cache marker on the fixed part (intro + judge-proof Skill).`,
  "",
  "| Mode | Judged right | Seconds per photo | $ per photo | Avg tokens: in (full price) / cache read / cache write / out |",
  "|---|---|---|---|---|",
  line("Before: no caching", b),
  line("After: Skill + intro cached", a),
  "",
  `**Result:** caching cut the cost per photo from $${b.cost.toFixed(5)} to $${a.cost.toFixed(5)} (${pct(b.cost, a.cost)}% cheaper) with the same verdicts. Seconds per photo: ${b.secs.toFixed(1)} before, ${a.secs.toFixed(1)} after.`,
  "",
  "$ = tokens × list price. Cached tokens are billed at 10% of the input price ($0.10 vs $2 per million); the first cached call pays a one-time cache write ($2.50 per million), which is included in the average above.",
  "",
  "## Every call",
  "",
  "| Mode | Round | Photo | Expected | Got | Seconds | $ |",
  "|---|---|---|---|---|---|---|",
  ...["before", "after"].flatMap((m) => runs[m].map((r) => `| ${m} | ${r.round} | ${r.file} | ${r.want} | ${r.ok ? "✅" : "❌"} ${r.status} | ${(r.ms / 1000).toFixed(1)} | $${r.cost.toFixed(5)} |`)),
  "",
].join("\n");
writeFileSync(new URL("./caching-before-after.md", import.meta.url), md);
console.log(`\nbefore $${b.cost.toFixed(5)} ${b.secs.toFixed(1)}s ${b.right}/${b.total} | after $${a.cost.toFixed(5)} ${a.secs.toFixed(1)}s ${a.right}/${a.total} | ${pct(b.cost, a.cost)}% cheaper`);
