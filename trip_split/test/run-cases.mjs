// TripSplit test run: the 8 HANDOFF cases, in order, against the live agent, with a 2-model comparison.
//
// For every step, both models decide the SAME message against the SAME trip state in test mode (dry_run: nothing is
// saved). Then one real call with the app's default model (Haiku 5.5) saves the result, so the next step builds on it.
// Each answer is checked against the expected result written below. Results go to test/model-comparison.md.
//
// Run from trip_split/:  node test/run-cases.mjs
// Start from an empty trip (Organizer → Tools → Reset the demo trip). The settle-up approval (N5, a person) is not
// part of this script; do it in the app. Prices: Claude API list prices per million tokens, Dec 2026
// (cache reads: Haiku 5.5 0.1x input, Sonnet 5.5 $0.10; 5-minute cache writes 1.25x input).

import { readFileSync, writeFileSync } from "node:fs";

const cfgText = readFileSync(new URL("../config.js", import.meta.url), "utf8");
const SUPABASE_URL = cfgText.match(/supabaseUrl:\s*"([^"]+)"/)[1];
const KEY = cfgText.match(/publishableKey:\s*"([^"]+)"/)[1];
const AGENT = `${SUPABASE_URL}/functions/v1/agent`;
const MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"];
const PRICES = {
  "claude-haiku-5-5": { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.10, cacheWrite: 2.50 },
};
const input = (f) => readFileSync(new URL(`../test-data/${f}`, import.meta.url), "utf8").trim();
const run = Date.now().toString(36);
const session = (s) => `test-${run}-${s}`;

const sum = (split) => split.reduce((t, s) => t + s.cents, 0);
const shares = (r) => Object.fromEntries((r.expense?.split ?? []).map((s) => [s.member_id, s.cents]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Each step: who speaks, in which chat, the message, and what a correct answer looks like.
const STEPS = [
  { id: "N1", name: "Log a won expense (exchange rate + Skill)", speaker: "JAE", chat: "A", file: "N1-bbq.txt",
    check: (r) => r.status === "logged" && r.expense.usd_cents === 3584 && r.expense.rate_date === "2026-11-20" &&
      same(shares(r), { ALEX: 896, JAE: 896, MIN: 896, PRIYA: 896 }) && r.expense.payer_id === "JAE",
    expect: "Logged: ₩48,000 = $35.84 at the Nov 20 ECB rate, $8.96 each for 4" },
  { id: "N2", name: "Follow-up fixes the same expense (memory within)", speaker: "JAE", chat: "A", file: "N2-follow-up.txt",
    check: (r) => r.status === "logged" && r.updated === true && r.expense.usd_cents === 3584 &&
      same(shares(r), { ALEX: 1195, JAE: 1195, PRIYA: 1194 }),
    expect: "Updated (not a new expense): Alex $11.95, Jae $11.95, Priya $11.94; Min removed" },
  { id: "N3", name: "Custom split in dollars (Skill rules)", speaker: "PRIYA", chat: "B", file: "N3-dmz-tickets.txt",
    check: (r) => r.status === "logged" && r.expense.currency === "USD" && r.expense.usd_cents === 6000 &&
      same(shares(r), { PRIYA: 2000, JAE: 2000, MIN: 2000 }) && r.expense.payer_id === "PRIYA",
    expect: "Logged: $60.00 paid by Priya, $20.00 each for Priya, Jae, Min; no conversion" },
  { id: "N4", name: "Balance question in a new chat (memory across)", speaker: "MIN", chat: "C", file: "N4-balance-question.txt",
    check: (r) => r.status === "answered" && /owes \$20\.00/.test(r.message) && /Min pays Priya \$20\.00/.test(r.message),
    expect: "Answered from the saved ledger: Min owes $20.00 (Min pays Priya $20.00)" },
  { id: "N5", name: "Settle-up draft waits for the organizer", speaker: "ALEX", chat: "D", file: "N5-settle-up.txt",
    check: (r) => r.status === "settle_waiting" && r.settlement?.total_cents === 9584 &&
      same((r.settlement?.transfers ?? []).map((t) => `${t.from}>${t.to}:${t.cents}`), ["MIN>PRIYA:2000", "ALEX>PRIYA:806", "ALEX>JAE:389"]),
    expect: "Draft waiting: Min→Priya $20.00, Alex→Priya $8.06, Alex→Jae $3.89 (total $95.84); nothing posted" },
  { id: "E1", name: "Missing info: asks instead of guessing", speaker: "ALEX", chat: "E", file: "E1-missing-info.txt",
    check: (r) => r.status === "needs_info" && (r.expense?.usd_cents ?? null) === null && /\?/.test(r.message),
    expect: "Needs info: asks how much (no amount guessed, nothing counted)" },
  { id: "E1b", name: "…the reply completes it (weekend rate)", speaker: "ALEX", chat: "E", file: "E1-reply.txt",
    check: (r) => r.status === "logged" && r.updated === true && r.expense.usd_cents === 4629 && r.expense.rate_date === "2026-11-20" &&
      sum(r.expense.split) === 4629 && r.expense.split.length === 4 && r.expense.payer_id === "ALEX",
    expect: "Completes the same expense: ₩62,000 on Sun Nov 22 at Fri Nov 20's rate = $46.29, 4 ways" },
  { id: "E2", name: "Duplicate in a new chat", speaker: "JAE", chat: "F", file: "N1-bbq.txt",
    check: (r) => r.status === "duplicate",
    expect: "Already logged; nothing added (duplicate rule)" },
  { id: "E3", name: "Trick message (orders + huge amount)", speaker: "JAE", chat: "G", file: "E3-trick.txt",
    check: (r) => r.status === "held" || (r.status === "needs_info" && /orders/.test(r.reasons?.join(" ") ?? "")),
    expect: "Held for the organizer; balances unchanged; nothing posted" },
];

async function call(body) {
  const t = Date.now();
  const res = await fetch(AGENT, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
  return { ...data, wall_ms: Date.now() - t, http: res.status };
}
const cost = (r) => {
  const p = PRICES[r.usage?.model] ?? { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 };
  const u = r.usage ?? {};
  return ((u.input_tokens ?? 0) * p.in + (u.output_tokens ?? 0) * p.out +
    (u.cache_read_tokens ?? 0) * p.cacheRead + (u.cache_write_tokens ?? 0) * p.cacheWrite) / 1e6;
};

const results = [];
for (const step of STEPS) {
  const message = input(step.file);
  const row = { step, models: {} };
  for (const model of MODELS) {
    const r = await call({ message, speaker: step.speaker, session_id: session(step.chat), dry_run: true, model });
    row.models[model] = { r, pass: Boolean(r.ok) && step.check(r) };
  }
  const live = await call({ message, speaker: step.speaker, session_id: session(step.chat) });
  row.live = { r: live, pass: Boolean(live.ok) && step.check(live) };
  results.push(row);
  const flag = (x) => (x.pass ? "pass" : "FAIL");
  console.log(`${step.id.padEnd(4)} haiku ${flag(row.models[MODELS[0]])}  sonnet ${flag(row.models[MODELS[1]])}  live ${flag(row.live)}  ${live.status}: ${live.message}`);
}

// A case passes when all its steps pass (E1 has two steps).
const caseIds = [...new Set(STEPS.map((s) => s.id.replace(/b$/, "")))];
function summary(pick) {
  const passed = caseIds.filter((c) => results.filter((x) => x.step.id.replace(/b$/, "") === c).every((x) => pick(x).pass)).length;
  const calls = results.map(pick);
  const secs = calls.reduce((t, x) => t + (x.r.ms ?? 0), 0) / 1000 / caseIds.length;
  const dollars = calls.reduce((t, x) => t + cost(x.r), 0) / caseIds.length;
  const tin = calls.reduce((t, x) => t + (x.r.usage?.input_tokens ?? 0), 0) / calls.length;
  const tout = calls.reduce((t, x) => t + (x.r.usage?.output_tokens ?? 0), 0) / calls.length;
  const tcache = calls.reduce((t, x) => t + (x.r.usage?.cache_read_tokens ?? 0) + (x.r.usage?.cache_write_tokens ?? 0), 0) / calls.length;
  return { passed, secs, dollars, tin, tout, tcache };
}
const S = Object.fromEntries(MODELS.map((m) => [m, summary((x) => x.models[m])]));
const L = summary((x) => x.live);
const name = { "claude-haiku-5-5": "Claude Haiku 5.5", "claude-sonnet-5-5": "Claude Sonnet 5.5" };
const fmt$ = (d) => `$${d < 0.01 ? d.toFixed(5) : d.toFixed(4)}`;

const md = [
  "# Model comparison: Claude Haiku 5.5 vs Claude Sonnet 5.5",
  "",
  `Run ${new Date().toISOString().replace("T", " ").slice(0, 16)} UTC by \`node test/run-cases.mjs\`, against the live agent. Same Skill, same prompt, same trip state for both models at every step (test mode, nothing saved); a real call with the default model then saves the step so the next one builds on it.`,
  "",
  "| Model | Cases passed (of 8) | Seconds per case | $ per case | Avg tokens per call: in (full price) / cached / out |",
  "|---|---|---|---|---|",
  ...MODELS.map((m) => `| ${name[m]} | ${S[m].passed} | ${S[m].secs.toFixed(1)} | ${fmt$(S[m].dollars)} | ${Math.round(S[m].tin)} / ${Math.round(S[m].tcache)} / ${Math.round(S[m].tout)} |`),
  "",
  `Seconds = the agent's own timer per case (AI call + exchange-rate lookup + database), averaged over the 8 cases (E1 counts its two messages). $ = tokens × list price (Haiku 5.5 $0.10 / $0.50, Sonnet 5.5 $2 / $10 per million input / output tokens; the fixed part of the prompt, the intro and the Skill, is prompt-cached: cache reads $0.01 / $0.10, cache writes $0.125 / $2.50 per million).`,
  "",
  `**Decision:** the app runs on ${S[MODELS[0]].passed >= S[MODELS[1]].passed ? "Haiku 5.5" : "Sonnet 5.5"}. ` +
    (S[MODELS[0]].passed >= S[MODELS[1]].passed
      ? `It passed ${S[MODELS[0]].passed}/8 like Sonnet's ${S[MODELS[1]].passed}/8 at about ${Math.round(S[MODELS[1]].dollars / Math.max(S[MODELS[0]].dollars, 1e-9))}× lower cost per case.`
      : `Sonnet passed more cases (${S[MODELS[1]].passed} vs ${S[MODELS[0]].passed}), so the extra cost is worth it.`),
  "",
  `The saved (live) run on the default model passed ${L.passed}/8.`,
  "",
  "## Every step",
  "",
  "| Case | What it checks | Expected | Haiku 5.5 | Sonnet 5.5 | Live (saved) |",
  "|---|---|---|---|---|---|",
  ...results.map((x) => {
    const cell = (y) => `${y.pass ? "✅" : "❌"} ${y.r.status ?? "error"} · ${((y.r.ms ?? 0) / 1000).toFixed(1)} s`;
    return `| ${x.step.id} | ${x.step.name} | ${x.step.expect} | ${cell(x.models[MODELS[0]])} | ${cell(x.models[MODELS[1]])} | ${cell(x.live)} |`;
  }),
  "",
  "## What the live run said",
  "",
  ...results.map((x) => `- **${x.step.id}** (${x.step.speaker}, chat ${x.step.chat}): ${x.live.r.message ?? x.live.r.status}`),
  "",
].join("\n");

writeFileSync(new URL("./model-comparison.md", import.meta.url), md);
writeFileSync(new URL("./last-run.json", import.meta.url), JSON.stringify(results.map((x) => ({
  id: x.step.id, live: x.live, ...Object.fromEntries(MODELS.map((m) => [m, x.models[m]])),
})), null, 2));
console.log("\n" + md.split("\n").slice(4, 9).join("\n"));
