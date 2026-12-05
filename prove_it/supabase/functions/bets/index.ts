// ProveIt "bets" (Supabase Edge Function): everything except the photo judgment, all fixed code.
// Create / accept / cancel a bet, let the friend review a held photo, draft the results, and the human checkpoint:
// no credits move until the player who would lose credits (either player if nobody loses) approves the draft.
// Approving is the ONLY place anything is posted to Discord. Play credits only, never real money.
// Secrets: DISCORD_WEBHOOK_URL (optional; without it, results are settled but not posted).

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.117.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const WINDOWS = [2, 60, 720, 1440, 2880]; // minutes; 2 is the test window
const TEST_WINDOW = 2;
const WORDS = ["MANGO", "TIGER", "COMET", "PANDA", "MAPLE", "ROCKET", "LEMON", "OTTER", "CEDAR", "BISON"];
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
const pairOf = (a: string, b: string) => [a, b].sort().join("|");

// ---- Discord (the external tool): mentions are switched off, so even an edited "@everyone" pings nobody ----
const WEBHOOK = /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api\/(?:v\d+\/)?webhooks\/(\d+)\/([\w-]+)\/?$/;
function webhookUrl(): string | null {
  const raw = (Deno.env.get("DISCORD_WEBHOOK_URL") ?? "").trim().replace(/^["']|["']$/g, "").split("?")[0];
  const m = raw.match(WEBHOOK);
  return m ? `https://discord.com/api/webhooks/${m[1]}/${m[2]}` : null;
}
async function postToDiscord(text: string): Promise<{ id: string } | { error: string }> {
  const url = webhookUrl();
  if (!url) return { error: "Discord isn't connected yet (DISCORD_WEBHOOK_URL is missing)." };
  try {
    const res = await fetch(`${url}?wait=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text, username: "ProveIt", allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { error: `Discord answered ${res.status}.` };
    const body = await res.json().catch(() => ({}));
    return { id: String(body?.id ?? "") };
  } catch (e) {
    return { error: `Discord didn't answer (${e instanceof Error ? e.name : "error"}).` };
  }
}

async function balance(db: SupabaseClient, player: string) {
  const { data } = await db.from("pi_ledger").select("amount").eq("player_id", player);
  return (data ?? []).reduce((s, r) => s + r.amount, 0);
}
async function pot(db: SupabaseClient, pair: string) {
  const { data } = await db.from("pi_ledger").select("amount").eq("pair", pair);
  return (data ?? []).reduce((s, r) => s + r.amount, 0);
}
async function ledger(db: SupabaseClient, rows: Record<string, unknown>[]) {
  const { error } = await db.from("pi_ledger").insert(rows);
  if (error) throw new AppError(`Saving credits failed: ${error.message}`, 500);
}
async function getBet(db: SupabaseClient, id: string) {
  const { data } = await db.from("pi_bets").select("*").eq("id", id).maybeSingle();
  if (!data) throw new AppError("That bet wasn't found.", 404);
  return data;
}
// Move a bet from one status to the next only if nobody else did first (no double payouts).
async function advance(db: SupabaseClient, id: string, from: string, patch: Record<string, unknown>) {
  const { data } = await db.from("pi_bets").update(patch).eq("id", id).eq("status", from).select();
  if (!data?.length) throw new AppError("This bet just changed. Refresh and try again.", 409);
  return data[0];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });
  if (req.method === "GET") {
    return json({ ok: true, discord: Boolean(webhookUrl()),
      message: webhookUrl() ? "Bets are running and Discord is connected." : "Bets are running; Discord isn't connected yet." });
  }
  if (req.method !== "POST") return json({ ok: false, message: "Use POST." }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");
    const { data: players } = await db.from("pi_players").select("id, name");
    const ids = new Set((players ?? []).map((p) => p.id));
    const nm = (id: string) => players?.find((p) => p.id === id)?.name ?? id;
    const me = String(body.player ?? "").toUpperCase();
    if (action !== "reset" && !ids.has(me)) throw new AppError("Pick who you are first.");
    const now = new Date();

    if (action === "create") {
      const friend = String(body.friend ?? "").toUpperCase();
      if (!ids.has(friend) || friend === me) throw new AppError("Pick a friend to bet against.");
      const goal = String(body.goal ?? "").trim().replace(/\s+/g, " ");
      if (goal.length < 3 || goal.length > 120) throw new AppError("Write the goal in 3 to 120 characters.");
      const stake = Number(body.stake);
      if (!Number.isInteger(stake) || stake < 1 || stake > 100) throw new AppError("The stake must be a whole number from 1 to 100 credits.");
      const windowMinutes = Number(body.window_minutes);
      if (!WINDOWS.includes(windowMinutes)) throw new AppError("Pick a time window.");
      // Each bet is proven ONE way: a code word written in the photo, or a thing the photo must show (judged by sight).
      const rawMust = String(body.must_show ?? "").trim().replace(/\s+/g, " ");
      const proof = body.proof === "must" || body.proof === "code" ? body.proof : (rawMust ? "must" : "code");
      let code = "", mustShow = "";
      if (proof === "code") {
        code = String(body.code_word ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (code && (code.length < 3 || code.length > 12)) throw new AppError("The code word must be 3 to 12 letters or numbers.");
        if (!code) code = WORDS[Math.floor(Math.random() * WORDS.length)] + String(Math.floor(10 + Math.random() * 90));
      } else {
        // Plain words only: it goes to the AI as data.
        mustShow = rawMust;
        if (mustShow.length < 2) throw new AppError("Say what the photo must show, or use a code word instead.");
        if (mustShow.length > 80) throw new AppError("Keep \"Must show\" under 80 characters.");
        if (!/^[\p{L}\p{N} ,.'&()\-/]+$/u.test(mustShow)) throw new AppError("\"Must show\" can only use letters, numbers and simple punctuation.");
      }
      if ((await balance(db, me)) < stake) throw new AppError(`${nm(me)} doesn't have ${stake} credits.`);
      const { data: bet, error } = await db.from("pi_bets").insert({
        player_a: me, player_b: friend, goal, code_word: code, must_show: mustShow, stake, window_minutes: windowMinutes,
      }).select().single();
      if (error) throw new AppError(`Saving the bet failed: ${error.message}`, 500);
      await ledger(db, [{ player_id: me, bet_id: bet.id, amount: -stake, kind: "stake", note: `Stake: ${goal}` }]);
      return json({ ok: true, status: "waiting_friend", bet, message: `Bet created. ${stake} credits held. Waiting for ${nm(friend)} to accept.` });
    }

    if (action === "reset") {
      if (String(body.confirm ?? "") !== "RESET") throw new AppError("Type RESET to confirm.");
      await db.from("pi_ledger").delete().gte("id", 0);
      await db.from("pi_proofs").delete().not("id", "is", null);
      await db.from("pi_bets").delete().not("id", "is", null);
      await ledger(db, [...ids].map((p) => ({ player_id: p, amount: 100, kind: "start", note: "Starting demo credits" })));
      return json({ ok: true, status: "reset", message: "Demo reset: no bets, 100 credits each." });
    }

    const bet = await getBet(db, String(body.bet_id ?? ""));
    const inBet = me === bet.player_a || me === bet.player_b;
    const pair = pairOf(bet.player_a, bet.player_b);

    if (action === "accept") {
      if (me !== bet.player_b) throw new AppError(`Only ${nm(bet.player_b)} can accept this bet.`, 403);
      if (bet.status !== "waiting_friend") throw new AppError("This bet was already accepted or closed.", 409);
      if ((await balance(db, me)) < bet.stake) throw new AppError(`${nm(me)} doesn't have ${bet.stake} credits.`);
      const rollover = await pot(db, pair); // memory across bets: credits left from an earlier bet both missed
      const deadline = new Date(now.getTime() + bet.window_minutes * 60000).toISOString();
      const updated = await advance(db, bet.id, "waiting_friend", { status: "live", accepted_at: now.toISOString(), deadline, rollover_in: rollover });
      const rows: Record<string, unknown>[] = [{ player_id: me, bet_id: bet.id, amount: -bet.stake, kind: "stake", note: `Stake: ${bet.goal}` }];
      if (rollover > 0) rows.push({ pair, bet_id: bet.id, amount: -rollover, kind: "rollover_used", note: "Rollover added to this bet's pot" });
      await ledger(db, rows);
      return json({ ok: true, status: "live", bet: updated,
        message: `Bet on. Pot: ${bet.stake * 2 + rollover} credits${rollover ? ` (includes ${rollover} rolled over)` : ""}. Deadline: ${deadline}.` });
    }

    if (action === "cancel") {
      if (me !== bet.player_a) throw new AppError("Only the player who made the bet can cancel it.", 403);
      await advance(db, bet.id, "waiting_friend", { status: "called_off", reject_reason: "Cancelled before it started", settled_at: now.toISOString() });
      await ledger(db, [{ player_id: me, bet_id: bet.id, amount: bet.stake, kind: "refund", note: "Cancelled before it started" }]);
      return json({ ok: true, status: "called_off", message: "Cancelled. Your stake is back." });
    }

    if (action === "end_now") {
      if (!inBet) throw new AppError("Only the players can do that.", 403);
      if (bet.window_minutes !== TEST_WINDOW) throw new AppError("Only 2-minute test bets can end early.", 403);
      await advance(db, bet.id, "live", { deadline: now.toISOString() });
      return json({ ok: true, status: "live", message: "Deadline moved to now (test bet)." });
    }

    if (action === "review_proof") {
      const { data: proof } = await db.from("pi_proofs").select("*").eq("id", String(body.proof_id ?? "")).eq("bet_id", bet.id).maybeSingle();
      if (!proof) throw new AppError("That photo wasn't found.", 404);
      if (proof.status !== "held") throw new AppError("Only held photos need review.", 409);
      if (me !== (proof.player_id === bet.player_a ? bet.player_b : bet.player_a)) throw new AppError("Your friend reviews your held photo, not you.", 403);
      if (bet.status !== "live") throw new AppError("This bet is closed.", 409);
      const count = body.decision === "count";
      await db.from("pi_proofs").update({ status: count ? "counted" : "not_counted",
        reasons: [...(proof.reasons ?? []), `${nm(me)} ${count ? "counted it" : "didn't count it"}.`] }).eq("id", proof.id);
      return json({ ok: true, status: count ? "counted" : "not_counted", message: count ? "Counted as proof." : "Not counted." });
    }

    if (action === "check_results") {
      if (!inBet) throw new AppError("Only the players can check results.", 403);
      if (bet.status !== "live") throw new AppError(bet.status === "results" ? "Results are already waiting for approval." : "This bet isn't running.", 409);
      const { data: proofs } = await db.from("pi_proofs").select("player_id, status").eq("bet_id", bet.id);
      const done = (p: string) => (proofs ?? []).some((x) => x.player_id === p && (x.status === "passed" || x.status === "counted"));
      const held = (proofs ?? []).filter((x) => x.status === "held");
      const aOk = done(bet.player_a), bOk = done(bet.player_b);
      const over = now.getTime() > Date.parse(bet.deadline);
      if (!over && !(aOk && bOk)) throw new AppError("Results open when both of you have proven it, or when the deadline passes.", 409);
      if (held.length) throw new AppError(`${nm(held[0].player_id)} has a held photo. ${nm(held[0].player_id === bet.player_a ? bet.player_b : bet.player_a)} has to count it or not first.`, 409);

      // The payout, computed by code. Rollover is split evenly when both finish (an odd credit goes to the bet's maker).
      const total = bet.stake * 2 + bet.rollover_in;
      let outcome: string, payouts: { player: string; credits: number }[] = [], rolloverOut = 0, approver: string[];
      if (aOk && bOk) {
        outcome = "both_done";
        const half = Math.floor(bet.rollover_in / 2);
        payouts = [{ player: bet.player_a, credits: bet.stake + half + (bet.rollover_in % 2) }, { player: bet.player_b, credits: bet.stake + half }];
        approver = [bet.player_a, bet.player_b];
      } else if (aOk || bOk) {
        const winner = aOk ? bet.player_a : bet.player_b;
        outcome = "one_won";
        payouts = [{ player: winner, credits: total }];
        approver = [winner === bet.player_a ? bet.player_b : bet.player_a]; // the player who loses credits approves
      } else {
        outcome = "both_missed";
        rolloverOut = total;
        approver = [bet.player_a, bet.player_b];
      }
      const line = (p: string, ok: boolean) => `${ok ? "✅" : "❌"} ${nm(p)} ${ok ? "proved it" : "didn't prove it in time"}`;
      const result = outcome === "both_done" ? `Both did it, so everyone gets their credits back (${payouts.map((p) => `${nm(p.player)} +${p.credits}`).join(", ")}).`
        : outcome === "one_won" ? `${nm(payouts[0].player)} wins the pot: +${total} credits.`
        : `Nobody did it, so the ${total}-credit pot rolls over to their next bet.`;
      const text = [`ProveIt · "${bet.goal}"`, line(bet.player_a, aOk), line(bet.player_b, bOk), result, "Play credits only, not real money."].join("\n");
      const proposal = { outcome, payouts, rollover_out: rolloverOut, total, a_ok: aOk, b_ok: bOk, approver };
      const updated = await advance(db, bet.id, "live", { status: "results", proposal, result_text: text });
      return json({ ok: true, status: "results", bet: updated,
        message: `Results drafted. Nothing moves until ${approver.map(nm).join(" or ")} approves.` });
    }

    if (action === "approve" || action === "reject") {
      if (bet.status !== "results") throw new AppError("There are no results waiting for approval.", 409);
      const proposal = bet.proposal ?? {};
      const allowed: string[] = proposal.approver ?? [];
      if (!allowed.includes(me)) throw new AppError(`${allowed.map(nm).join(" or ")} approves these results, since they'd lose credits.`, 403);

      if (action === "reject") {
        const reason = String(body.reason ?? "").trim().slice(0, 300);
        if (reason.length < 3) throw new AppError("Write a short reason for rejecting.");
        await advance(db, bet.id, "results", { status: "called_off", reject_reason: reason, approved_by: me, settled_at: now.toISOString() });
        const rows: Record<string, unknown>[] = [
          { player_id: bet.player_a, bet_id: bet.id, amount: bet.stake, kind: "refund", note: "Bet called off" },
          { player_id: bet.player_b, bet_id: bet.id, amount: bet.stake, kind: "refund", note: "Bet called off" },
        ];
        if (bet.rollover_in > 0) rows.push({ pair, bet_id: bet.id, amount: bet.rollover_in, kind: "rollover_back", note: "Rollover returned" });
        await ledger(db, rows);
        return json({ ok: true, status: "called_off", message: "Rejected. The bet is called off, stakes are refunded, and nothing was posted." });
      }

      const text = String(body.text ?? bet.result_text).trim();
      if (text.length < 10 || text.length > MAX_POST) throw new AppError(`The message must be 10 to ${MAX_POST} characters.`);
      await advance(db, bet.id, "results", { status: "settled", approved_by: me, result_text: text, settled_at: now.toISOString() });
      const rows: Record<string, unknown>[] = (proposal.payouts ?? []).map((p: { player: string; credits: number }) => ({
        player_id: p.player, bet_id: bet.id, amount: p.credits, kind: proposal.outcome === "both_done" ? "refund" : "win", note: bet.goal,
      }));
      if (proposal.rollover_out > 0) rows.push({ pair, bet_id: bet.id, amount: proposal.rollover_out, kind: "rollover", note: "Both missed: rolls over" });
      if (rows.length) await ledger(db, rows);
      const posted = await postToDiscord(text);
      await db.from("pi_bets").update("error" in posted ? { post_error: posted.error } : { discord_message_id: posted.id, post_error: "" }).eq("id", bet.id);
      return json({ ok: true, status: "settled", discord: "error" in posted ? posted.error : "posted",
        message: "error" in posted ? `Approved and settled. ${posted.error}` : "Approved, settled, and posted to Discord." });
    }

    throw new AppError("Unknown action.");
  } catch (e) {
    const err = e as AppError;
    if (!(err instanceof AppError)) console.error(e);
    return json({ ok: false, message: err instanceof AppError ? err.message : "Something went wrong." }, err instanceof AppError ? err.status : 500);
  }
});
