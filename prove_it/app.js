// ProveIt website. Reads the database directly (read-only, through row-level security) and sends every change
// through the two Edge Functions: "prove" (the AI judges a photo) and "bets" (everything else, fixed code).
(function () {
  "use strict";
  var CFG = window.PROVEIT_CONFIG;
  var sb = window.supabase.createClient(CFG.supabaseUrl, CFG.publishableKey);
  var FN = CFG.supabaseUrl + "/functions/v1/";
  var COLORS = { CHRISTIAN: "#d4f25c", THEO: "#8fc8ff" };
  var LABELS = {
    waiting_friend: "Waiting for friend", live: "Live", results: "Waiting for approval", settled: "Settled", called_off: "Called off",
    passed: "Passed", failed: "Failed", held: "Held for friend", counted: "Counted by friend", not_counted: "Not counted", reused: "Reused photo",
  };
  var state = { players: [], bets: [], proofs: [], ledger: [] };

  function $(id) { return document.getElementById(id); }
  function el(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k]; else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return n;
  }
  function name(id) { var p = state.players.find(function (x) { return x.id === id; }); return p ? p.name : id; }
  function me() { return localStorage.getItem("pi.me") || "CHRISTIAN"; }
  function pill(s) { return el("span", { class: "pill " + s, text: LABELS[s] || s }); }
  function avatar(id) { return el("span", { class: "avatar", style: "background:" + (COLORS[id] || "#888"), "aria-hidden": "true", text: name(id).charAt(0) }); }
  var toastTimer;
  function toast(text, isError) {
    var t = $("toast"); t.textContent = text; t.className = "toast" + (isError ? " error" : ""); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, isError ? 7000 : 4500);
  }
  function balance(id) { return state.ledger.filter(function (r) { return r.player_id === id; }).reduce(function (s, r) { return s + r.amount; }, 0); }
  function pairPot() { return state.ledger.filter(function (r) { return r.pair; }).reduce(function (s, r) { return s + r.amount; }, 0); }
  function windowLabel(m) { return m === 2 ? "2 min (test)" : m === 60 ? "1 hour" : (m / 60) + " hours"; }
  function left(deadline) {
    var ms = Date.parse(deadline) - Date.now();
    if (ms <= 0) return "Time's up";
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? h + "h " : "") + (h || m ? m + "m " : "") + (h ? "" : sec + "s") + " left";
  }

  async function call(fn, body) {
    var res = await fetch(FN + fn, { method: "POST", headers: { apikey: CFG.publishableKey, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    var data = await res.json().catch(function () { return { ok: false, message: "The server didn't answer (HTTP " + res.status + ")." }; });
    if (!data.ok) throw new Error(data.message || "Something went wrong.");
    return data;
  }
  async function act(body, btn) {
    if (btn) btn.disabled = true;
    try {
      var r = await call("bets", Object.assign({ player: me() }, body));
      toast(r.message.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, function (iso) { return new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }); }));
      await load(); return r;
    }
    catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
  }

  async function load() {
    var r = await Promise.all([
      sb.from("pi_players").select("*").order("sort"),
      sb.from("pi_bets").select("*").order("created_at", { ascending: false }).limit(12),
      sb.from("pi_proofs").select("*").order("created_at"),
      sb.from("pi_ledger").select("player_id, pair, amount"),
    ]);
    state.players = r[0].data || []; state.bets = r[1].data || []; state.proofs = r[2].data || []; state.ledger = r[3].data || [];
    render();
  }

  function render() {
    var picker = $("picker"); picker.textContent = "";
    state.players.forEach(function (p) {
      var b = el("button", { type: "button", class: "person", role: "radio", "aria-checked": String(p.id === me()) }, avatar(p.id), p.name);
      b.addEventListener("click", function () { localStorage.setItem("pi.me", p.id); render(); });
      picker.appendChild(b);
    });
    var w = $("wallets"); w.textContent = "";
    state.players.forEach(function (p) { w.appendChild(el("li", null, el("b", { text: String(balance(p.id)) }), el("span", { text: p.name + "'s credits" }))); });
    w.appendChild(el("li", null, el("b", { text: String(pairPot()) }), el("span", { text: "Rollover pot (next bet)" })));
    var f = $("friend"); var keep = f.value; f.textContent = "";
    state.players.filter(function (p) { return p.id !== me(); }).forEach(function (p) { f.appendChild(el("option", { value: p.id, text: p.name })); });
    if (keep && keep !== me()) f.value = keep;
    var box = $("bets"); box.textContent = "";
    if (!state.bets.length) box.appendChild(el("p", { class: "empty", text: "No bets yet. Make one above." }));
    state.bets.forEach(function (b) { box.appendChild(betCard(b)); });
    tick();
  }

  function betCard(b) {
    var proofs = state.proofs.filter(function (p) { return p.bet_id === b.id; });
    var pot = b.stake * 2 + (b.rollover_in || 0);
    var inBet = me() === b.player_a || me() === b.player_b;
    var clock = el("b", { class: "clock", "data-deadline": b.deadline || "" , text: b.status === "live" ? left(b.deadline) : b.status === "waiting_friend" ? windowLabel(b.window_minutes) : "Closed" });
    var card = el("article", { class: "bet" },
      el("div", { class: "bet-head" },
        el("div", null, el("h3", { text: b.goal }),
          el("p", { class: "meta", text: name(b.player_a) + " vs " + name(b.player_b) + " · " + b.stake + " credits each · " + windowLabel(b.window_minutes) })),
        pill(b.status)),
      el("div", { class: "stats" },
        el("div", { class: "stat" }, el("b", { text: String(pot) }), el("span", { text: b.rollover_in ? "Pot (incl. " + b.rollover_in + " rollover)" : "Pot (credits)" })),
        el("div", { class: "stat code" }, el("b", { text: b.code_word }), el("span", { text: "Code word: show it in your photo" })),
        el("div", { class: "stat" }, clock, el("span", { text: "Time" }))));

    if (b.status === "waiting_friend") {
      var row = el("div", { class: "actions" });
      if (me() === b.player_b) { var acc = el("button", { type: "button", text: "Accept & stake " + b.stake }); acc.addEventListener("click", function () { act({ action: "accept", bet_id: b.id }, acc); }); row.appendChild(acc); }
      else if (me() === b.player_a) { row.appendChild(el("span", { class: "muted", text: "Waiting for " + name(b.player_b) + " to accept. " })); var c = el("button", { type: "button", class: "ghost small", text: "Cancel" }); c.addEventListener("click", function () { act({ action: "cancel", bet_id: b.id }, c); }); row.appendChild(c); }
      card.appendChild(row);
      return card;
    }

    var sides = el("div", { class: "sides" });
    [b.player_a, b.player_b].forEach(function (pid) { sides.appendChild(side(b, pid, proofs.filter(function (p) { return p.player_id === pid; }))); });
    card.appendChild(sides);

    if (b.status === "live" && inBet) {
      var row2 = el("div", { class: "actions" });
      var chk = el("button", { type: "button", class: "ghost", text: "Check results" });
      chk.addEventListener("click", function () { act({ action: "check_results", bet_id: b.id }, chk); });
      row2.appendChild(chk);
      if (b.window_minutes === 2) { var end = el("button", { type: "button", class: "ghost small", text: "End now (test)" }); end.addEventListener("click", function () { act({ action: "end_now", bet_id: b.id }, end); }); row2.appendChild(end); }
      card.appendChild(row2);
    }
    if (b.status === "results") card.appendChild(resultsPanel(b));
    if (b.status === "settled") card.appendChild(el("div", { class: "panel" }, el("p", { class: "why", text: "Approved by " + name(b.approved_by) + ". " + (b.discord_message_id ? "Posted to Discord." : b.post_error ? "Not posted: " + b.post_error : "") }), el("p", { class: "why", text: b.result_text })));
    if (b.status === "called_off") card.appendChild(el("div", { class: "panel" }, el("p", { class: "why", text: "Called off" + (b.approved_by ? " by " + name(b.approved_by) : "") + ": " + b.reject_reason + ". Stakes were refunded and nothing was posted." })));
    return card;
  }

  function side(b, pid, proofs) {
    var done = proofs.some(function (p) { return p.status === "passed" || p.status === "counted"; });
    var heldProof = proofs.find(function (p) { return p.status === "held"; });
    var s = el("div", { class: "side" }, el("div", { class: "side-head" }, el("span", { class: "row" }, avatar(pid), name(pid)), done ? pill("passed") : heldProof ? pill("held") : el("span", { class: "muted small", text: proofs.length ? "Not proven yet" : "No photo yet" })));
    proofs.forEach(function (p) {
      var memo = el("details", { class: "memo" }, el("summary", { text: "What the AI looked at" }));
      var ul = el("ul"); (p.agent_notes || []).concat(["Model: " + p.ai_model]).forEach(function (n) { ul.appendChild(el("li", { text: n })); }); memo.appendChild(ul);
      var reasons = el("ul", { class: "reasons" }); (p.reasons || []).forEach(function (r) { reasons.appendChild(el("li", { text: r })); });
      var pr = el("div", { class: "proof" }, el("div", { class: "row between" }, el("span", { class: "muted small", text: "Photo " + p.attempt }), pill(p.status)),
        p.photo_url ? el("img", { src: p.photo_url, alt: "Proof photo " + p.attempt + " from " + name(pid), loading: "lazy" }) : null, reasons, memo);
      if (p.status === "held" && b.status === "live" && me() !== pid && (me() === b.player_a || me() === b.player_b)) {
        var yes = el("button", { type: "button", class: "small", text: "Count it" }), no = el("button", { type: "button", class: "ghost small", text: "Don't count" });
        yes.addEventListener("click", function () { act({ action: "review_proof", bet_id: b.id, proof_id: p.id, decision: "count" }, yes); });
        no.addEventListener("click", function () { act({ action: "review_proof", bet_id: b.id, proof_id: p.id, decision: "dont" }, no); });
        pr.appendChild(el("div", { class: "actions" }, yes, no));
      }
      s.appendChild(pr);
    });
    if (b.status === "live" && me() === pid && !done && !heldProof && Date.parse(b.deadline) > Date.now()) s.appendChild(uploader(b));
    return s;
  }

  function uploader(b) {
    var file = el("input", { type: "file", accept: "image/*", capture: "environment", "aria-label": "Proof photo" });
    var note = el("input", { type: "text", maxlength: "200", placeholder: "Note (optional)", "aria-label": "Note" });
    var send = el("button", { type: "button", text: "Send proof" });
    send.addEventListener("click", async function () {
      if (!file.files[0]) { toast("Pick or take a photo first.", true); return; }
      send.disabled = true; send.textContent = "Judging…";
      try {
        var img = await shrink(file.files[0]);
        var r = await call("prove", { bet_id: b.id, player: me(), image: img.data, media_type: img.type, note: note.value });
        toast(r.message, r.status !== "passed");
        await load();
      } catch (e) { toast(e.message, true); send.disabled = false; send.textContent = "Send proof"; }
    });
    return el("div", { class: "upload" }, el("label", null, "Your proof photo (show " + b.code_word + ")", file), note, send);
  }

  // Resize in the browser (max 1568 px, JPEG) so uploads are small and the AI reads them at full detail.
  function shrink(f) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(f), img = new Image();
      img.onload = function () {
        var scale = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        resolve({ data: c.toDataURL("image/jpeg", 0.85).split(",")[1], type: "image/jpeg" });
      };
      img.onerror = function () { reject(new Error("That file isn't a photo the browser can read.")); };
      img.src = url;
    });
  }

  function resultsPanel(b) {
    var p = b.proposal || {};
    var can = (p.approver || []).indexOf(me()) >= 0;
    var payout = p.outcome === "both_done" ? "Both proved it: " + p.payouts.map(function (x) { return name(x.player) + " +" + x.credits; }).join(", ") + " (stakes back)."
      : p.outcome === "one_won" ? name(p.payouts[0].player) + " wins the pot: +" + p.total + " credits."
      : "Neither proved it: the " + p.total + "-credit pot rolls over to the next bet.";
    var panel = el("div", { class: "panel" }, el("div", { class: "row between" }, el("b", { text: "Results (drafted by code)" }), pill("results")),
      el("p", { class: "why", text: payout + " Nothing moves until " + (p.approver || []).map(name).join(" or ") + " approves" + (p.outcome === "one_won" ? ", since they'd lose credits." : ".") }));
    if (!can) { panel.appendChild(el("p", { class: "muted small", text: "Switch \"You are\" to " + (p.approver || []).map(name).join(" or ") + " to review." })); return panel; }
    var text = el("textarea", { rows: "6", "aria-label": "Results message to post" }); text.value = b.result_text;
    var reason = el("input", { type: "text", placeholder: "Reason (needed to reject)", "aria-label": "Reason for rejecting" });
    var ok = el("button", { type: "button", text: "Approve & settle" }), no = el("button", { type: "button", class: "ghost", text: "Reject" });
    ok.addEventListener("click", function () { act({ action: "approve", bet_id: b.id, text: text.value }, ok); });
    no.addEventListener("click", function () { act({ action: "reject", bet_id: b.id, reason: reason.value }, no); });
    panel.appendChild(el("label", null, "Message posted to your Discord (you can edit it)", text));
    panel.appendChild(reason);
    panel.appendChild(el("div", { class: "actions" }, ok, no));
    return panel;
  }

  function tick() {
    document.querySelectorAll(".clock[data-deadline]").forEach(function (c) {
      var d = c.getAttribute("data-deadline"); if (d && c.textContent !== "Closed" && Date.parse(d)) c.textContent = left(d);
    });
  }

  $("newBet").addEventListener("submit", function (e) {
    e.preventDefault();
    act({ action: "create", friend: $("friend").value, goal: $("goal").value, stake: Number($("stake").value),
      window_minutes: Number($("window").value), code_word: $("code").value }, $("createBtn")).then(function (r) { $("createBtn").disabled = false; if (r) { $("goal").value = ""; $("code").value = ""; } });
  });
  $("refresh").addEventListener("click", load);
  $("reset").addEventListener("click", function () {
    var typed = window.prompt("Type RESET to delete every bet and give both players 100 credits again.");
    if (typed === "RESET") act({ action: "reset", confirm: "RESET" });
  });
  setInterval(tick, 1000);
  setInterval(function () { if (!document.hidden && !document.activeElement.matches("input, textarea, select")) load(); }, 10000);
  load();
})();
