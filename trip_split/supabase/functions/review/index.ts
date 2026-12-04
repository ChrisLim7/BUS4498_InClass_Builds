// TripSplit review (Supabase Edge Function): the human checkpoint.
// Only the signed-in organizer can use it. It approves or rejects held expenses, approves (with edits) or rejects
// a settle-up, and resets the demo trip. Approving a settle-up is the ONLY place anything is sent to Discord.
// Secrets: DISCORD_WEBHOOK_URL (the #settle-up channel's webhook).

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.117.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const MAX_POST = 1800;

class AppError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}
function serverKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const parsed = JSON.parse(keys);
      if (parsed?.default) return parsed.default;
    } catch { /* fall through */ }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
// Accepts discord.com, discordapp.com, ptb./canary. links and /api/v10/ paths; ignores spaces, quotes and a trailing slash.
const WEBHOOK = /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api\/(?:v\d+\/)?webhooks\/(\d+)\/([\w-]+)\/?$/;
function rawWebhook(): string {
  return (Deno.env.get("DISCORD_WEBHOOK_URL") ?? "").trim().replace(/^["']|["']$/g, "").split("?")[0];
}
function webhookUrl(): string | null {
  const m = rawWebhook().match(WEBHOOK);
  return m ? `https://discord.com/api/webhooks/${m[1]}/${m[2]}` : null;
}
// Says what's wrong with the secret without ever showing it.
function webhookProblem(): string {
  const raw = rawWebhook();
  if (!raw) return "The DISCORD_WEBHOOK_URL secret is missing.";
  if (webhookUrl()) return "";
  let host = "";
  try { host = new URL(raw).host; } catch { return "DISCORD_WEBHOOK_URL is set but isn't a URL."; }
  return `DISCORD_WEBHOOK_URL is set (${raw.length} characters, host ${host}) but isn't a Discord webhook URL (https://discord.com/api/webhooks/…).`;
}
function dollars(cents: number) {
  return `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

// The external tool's action: post one message to the group's Discord channel. Mentions are switched off,
// so even an edited "@everyone" can't ping anyone.
async function postToDiscord(text: string): Promise<{ id: string } | { error: string }> {
  const url = webhookUrl();
  if (!url) return { error: `Discord isn't connected yet. ${webhookProblem()}` };
  try {
    const res = await fetch(`${url}?wait=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text, username: "TripSplit", allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { error: `Discord answered ${res.status}.` };
    const body = await res.json().catch(() => ({}));
    return { id: String(body?.id ?? "") };
  } catch (e) {
    return { error: `Discord didn't answer (${e instanceof Error ? e.name : "error"}).` };
  }
}

async function organizer(db: SupabaseClient, req: Request): Promise<string> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (token.split(".").length !== 3) throw new AppError("Sign in as the organizer first.", 401);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) throw new AppError("Your sign-in expired. Sign in again.", 401);
  return data.user.email ?? data.user.id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });

  if (req.method === "GET") {
    return json({ ok: true, ready: true, discord: Boolean(webhookUrl()),
      message: webhookUrl() ? "Review is running and Discord is connected." : `Review is running; Discord isn't connected yet. ${webhookProblem()}` });
  }
  if (req.method !== "POST") return json({ ok: false, message: "Use POST." }, 405);

  try {
    const who = await organizer(db, req);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");
    const id = String(body.id ?? "");
    const now = new Date().toISOString();

    if (action === "approve_expense" || action === "reject_expense") {
      const { data: e } = await db.from("expenses").select("*").eq("id", id).single();
      if (!e) throw new AppError("That expense wasn't found.", 404);
      if (e.status !== "held") throw new AppError(`Only held expenses can be reviewed (this one is ${e.status}).`, 409);
      if (action === "reject_expense") {
        const reason = String(body.reason ?? "").trim().slice(0, 300);
        if (reason.length < 3) throw new AppError("Write a short reason for rejecting it.");
        await db.from("expenses").update({ status: "rejected", status_reason: `Rejected by the organizer: ${reason}`,
          reviewed_by: who, reviewed_at: now, updated_at: now }).eq("id", id);
        return json({ ok: true, status: "rejected", message: "Rejected. It never counts in any balance." });
      }
      if (e.usd_cents == null || !Array.isArray(e.split) || !e.split.length) {
        throw new AppError("This expense has no converted amount or split, so it can't be approved. Reject it and log it again with the missing details.", 409);
      }
      const { error } = await db.from("expenses").update({ status: "logged", status_reason: `Approved by the organizer.`,
        reviewed_by: who, reviewed_at: now, updated_at: now }).eq("id", id);
      if (error) throw new AppError(error.code === "23505" ? "The same expense is already logged." : error.message, 409);
      return json({ ok: true, status: "logged", message: `Approved: it now counts (${dollars(e.usd_cents)}).` });
    }

    if (action === "approve_settlement" || action === "reject_settlement") {
      const { data: s } = await db.from("settlements").select("*").eq("id", id).single();
      if (!s) throw new AppError("That settle-up wasn't found.", 404);
      if (s.status !== "waiting") throw new AppError(`This settle-up is already ${s.status}.`, 409);
      if (action === "reject_settlement") {
        const reason = String(body.reason ?? "").trim().slice(0, 300);
        if (reason.length < 3) throw new AppError("Write a short reason for rejecting it.");
        await db.from("settlements").update({ status: "rejected", reject_reason: reason, reviewed_by: who, reviewed_at: now }).eq("id", id);
        return json({ ok: true, status: "rejected", message: "Rejected. Nothing was posted to Discord." });
      }
      // The ledger must still match the draft the organizer is looking at.
      const { data: logged } = await db.from("expenses").select("usd_cents").eq("status", "logged");
      const total = (logged ?? []).reduce((sum, r) => sum + (r.usd_cents ?? 0), 0);
      if ((logged ?? []).length !== s.expense_count || total !== s.total_cents) {
        throw new AppError("The ledger changed since this draft was made. Reject it and ask for a new settle-up.", 409);
      }
      const text = String(body.text ?? s.draft_text).trim();
      if (text.length < 10 || text.length > MAX_POST) throw new AppError(`The message must be 10 to ${MAX_POST} characters.`);
      const posted = await postToDiscord(text);
      if ("error" in posted) {
        await db.from("settlements").update({ post_error: posted.error }).eq("id", id);
        throw new AppError(`${posted.error} The settle-up is still waiting; nothing was posted.`, 502);
      }
      await db.from("settlements").update({ status: "posted", final_text: text, reviewed_by: who, reviewed_at: now,
        discord_message_id: posted.id, post_error: "" }).eq("id", id);
      return json({ ok: true, status: "posted", message: "Approved and posted to the group's Discord.", discord_message_id: posted.id });
    }

    if (action === "reset") {
      await db.from("settlements").delete().not("id", "is", null);
      await db.from("expenses").delete().not("id", "is", null);
      await db.from("chat_turns").delete().gte("id", 0);
      return json({ ok: true, status: "reset", message: "The demo trip is empty again. The group and the agent-run log are kept." });
    }

    throw new AppError("Unknown action.");
  } catch (e) {
    const err = e as AppError;
    if (!(err instanceof AppError)) console.error(e);
    return json({ ok: false, message: err instanceof AppError ? err.message : "Something went wrong." }, err instanceof AppError ? err.status : 500);
  }
});
