// Copies the Skill (agent/skills/log-trip-expense/SKILL.md, made with the BUS4498 Skill Builder) into the agent
// function as skill.ts. The Edge Function bundle only includes code, so the Skill ships as a text module.
// Run after any change to SKILL.md, then redeploy the agent:  node scripts/sync-skill.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const src = new URL("../agent/skills/log-trip-expense/SKILL.md", import.meta.url);
const out = new URL("../supabase/functions/agent/skill.ts", import.meta.url);
const text = readFileSync(src, "utf8");
const sha = createHash("sha256").update(text).digest("hex");
writeFileSync(out,
  "// GENERATED from agent/skills/log-trip-expense/SKILL.md by scripts/sync-skill.mjs. Do not edit by hand.\n" +
  `export const SKILL_SHA256 = "${sha}";\n` +
  "export const SKILL_MD = `" + text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${") + "`;\n");
console.log(`skill.ts written (${text.length} characters, sha256 ${sha})`);
