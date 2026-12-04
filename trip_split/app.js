/* TripSplit website. Plain script, no build step.
   Reads with the publishable key (the security rules decide what's visible). Every change goes through the
   Edge Functions: "agent" for chat messages, "review" for the organizer. User text is shown with textContent. */
(function () {
  "use strict";
  var CFG = window.TRIPSPLIT_CONFIG || {};
  var FN = CFG.supabaseUrl + "/functions/v1/";
  var sb = window.supabase.createClient(CFG.supabaseUrl, CFG.publishableKey);
  // $ per million tokens: input, output, cache read, cache write (5-minute).
  var PRICES = { "claude-haiku-5-5": [0.10, 0.50, 0.01, 0.125], "claude-sonnet-5-5": [2, 10, 0.10, 2.50] };
  var COLORS = { ALEX: "#1d5c48", JAE: "#2d4a8a", MIN: "#9a4b2c", PRIYA: "#6b3f8f" };
  var LABELS = {
    logged: "Logged", needs_info: "Needs info", held: "Held for organizer", duplicate: "Already logged",
    answered: "Answered", settle_waiting: "Waiting for organizer", not_expense: "Not an expense", error: "Error",
    rejected: "Rejected", waiting: "Waiting for organizer", posted: "Posted to Discord",
  };

  var state = { members: [], expenses: [], settlement: null, session: null, user: null, seen: {} };
  var $ = function (id) { return document.getElementById(id); };

  // ---------- small DOM helper (text only, never HTML) ----------
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") node.className = attrs[k];
      else if (k === "text") node.textContent = attrs[k];
      else if (k === "style") node.setAttribute("style", attrs[k]);
      else node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return node;
  }
  function dollars(cents) { return (cents < 0 ? "-" : "") + "$" + (Math.abs(cents) / 100).toFixed(2); }
  function money(amount, cur) {
    amount = Number(amount);
    if (cur === "KRW") return "₩" + Math.round(amount).toLocaleString("en-US");
    if (cur === "JPY") return "¥" + Math.round(amount).toLocaleString("en-US");
    if (cur === "USD") return "$" + amount.toFixed(2);
    return amount.toLocaleString("en-US", { maximumFractionDigits: 2 }) + " " + cur;
  }
  function memberName(id) { var m = state.members.find(function (x) { return x.id === id; }); return m ? m.name : (id || "?"); }
  function avatar(id) { return el("span", { class: "avatar", style: "background:" + (COLORS[id] || "#555"), "aria-hidden": "true", text: memberName(id).charAt(0) }); }
  function pill(status) { return el("span", { class: "pill " + status, text: LABELS[status] || status }); }
  function toast(text) {
    var t = $("toast"); t.textContent = text; t.classList.add("show");
    clearTimeout(toast.timer); toast.timer = setTimeout(function () { t.classList.remove("show"); }, 3200);
  }
  function store(kind, key, value) {
    try { if (value === undefined) return window[kind].getItem(key); if (value === null) window[kind].removeItem(key); else window[kind].setItem(key, value); } catch (e) { return null; }
  }

  // ---------- session (memory within a session) ----------
  function newId() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); }
  function startSession(fresh) {
    if (fresh) { store("sessionStorage", "ts.session", null); store("sessionStorage", "ts.thread", null); }
    state.session = store("sessionStorage", "ts.session") || newId();
    store("sessionStorage", "ts.session", state.session);
    $("sessionLabel").textContent = "Chat " + state.session.slice(0, 8) + " · the agent remembers this chat";
    $("thread").querySelectorAll(".msg").forEach(function (n) { n.remove(); });
    var saved = [];
    try { saved = JSON.parse(store("sessionStorage", "ts.thread") || "[]"); } catch (e) { saved = []; }
    saved.forEach(function (m) { renderMessage(m, false); });
    $("emptyThread").hidden = saved.length > 0;
  }
  function remember(m) {
    var saved = [];
    try { saved = JSON.parse(store("sessionStorage", "ts.thread") || "[]"); } catch (e) { saved = []; }
    saved.push(m); store("sessionStorage", "ts.thread", JSON.stringify(saved.slice(-40)));
  }

  function speaker() { return store("localStorage", "ts.speaker") || "JAE"; }
  function renderSpeakers() {
    var box = $("speakerPicker"); box.textContent = "";
    state.members.forEach(function (m) {
      var b = el("button", { type: "button", class: "person", role: "radio", "aria-checked": String(m.id === speaker()) }, avatar(m.id), m.name);
      b.addEventListener("click", function () { store("localStorage", "ts.speaker", m.id); renderSpeakers(); });
      box.appendChild(b);
    });
  }

  // ---------- chat ----------
  function renderMessage(m, scroll) {
    $("emptyThread").hidden = true;
    var node;
    if (m.role === "user") {
      node = el("div", { class: "msg user" }, el("div", { class: "who" }, memberName(m.speaker), avatar(m.speaker)), el("div", { class: "bubble", text: m.text }));
    } else {
      var r = m.result || {};
      var inner = el("div", { class: "bubble" }, el("div", null, pill(r.ok === false ? "error" : r.status)), el("div", { text: r.message || "" }));
      if (r.reasons && r.reasons.length) {
        var ul = el("ul", { class: "reasons" });
        r.reasons.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
        inner.appendChild(ul);
      }
      if (r.looked_at && r.looked_at.length) {
        var memo = el("details", { class: "memo" }, el("summary", { text: "What the agent looked at" }));
        var ul2 = el("ul");
        r.looked_at.forEach(function (x) { ul2.appendChild(el("li", { text: x })); });
        memo.appendChild(ul2);
        if (r.usage && r.usage.model) memo.appendChild(el("p", { class: "small", text: r.usage.model + " · " + (r.ms / 1000).toFixed(1) + " s · " + r.usage.input_tokens + " / " + r.usage.output_tokens + " tokens" }));
        inner.appendChild(memo);
      }
      node = el("div", { class: "msg agent" }, el("div", { class: "who" }, el("span", { class: "mini-mark", "aria-hidden": "true" }), "TripSplit"), inner);
    }
    $("thread").appendChild(node);
    if (scroll !== false) $("thread").scrollTop = $("thread").scrollHeight;
  }

  async function send(text) {
    text = (text || "").trim();
    if (!text) return;
    var who = speaker();
    var userMsg = { role: "user", speaker: who, text: text };
    renderMessage(userMsg); remember(userMsg);
    $("message").value = "";
    $("send").disabled = true;
    var typing = el("div", { class: "msg agent" }, el("div", { class: "bubble typing" }, el("i"), el("i"), el("i")));
    $("thread").appendChild(typing); $("thread").scrollTop = $("thread").scrollHeight;
    var result;
    try {
      var res = await fetch(FN + "agent", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: CFG.publishableKey },
        body: JSON.stringify({ message: text, speaker: who, session_id: state.session }),
      });
      result = await res.json().catch(function () { return { ok: false, message: "The agent sent an unreadable answer." }; });
    } catch (e) {
      result = { ok: false, message: "Couldn't reach the agent. Check your connection and try again." };
    }
    typing.remove();
    var agentMsg = { role: "agent", result: result };
    renderMessage(agentMsg); remember(agentMsg);
    $("send").disabled = false;
    await loadAll();
    if (state.user) loadOrganizer();
  }

  // ---------- trip data ----------
  async function loadAll() {
    var results = await Promise.all([
      sb.from("members").select("id, name, nicknames, is_organizer, sort").order("sort"),
      sb.from("expenses").select("id, created_at, status, status_reason, description, payer_id, amount, currency, expense_date, rate, rate_date, usd_cents, split, flags").in("status", ["logged", "held"]).order("expense_date", { ascending: true }).order("created_at", { ascending: true }),
      sb.from("settlements").select("id, created_at, status, transfers, total_cents, expense_count, draft_text, final_text, reviewed_at, reject_reason").order("created_at", { ascending: false }).limit(1),
    ]);
    if (results[0].error) { $("ledger").textContent = ""; $("ledger").appendChild(el("li", { class: "empty", text: "Couldn't load the trip. Is the Supabase project set up? (" + results[0].error.message + ")" })); return; }
    var firstLoad = !state.members.length;
    state.members = results[0].data || [];
    state.expenses = results[1].data || [];
    state.settlement = (results[2].data || [])[0] || null;
    if (firstLoad) renderSpeakers();
    renderLedger(); renderBalances(); renderSettle(); renderStats();
  }

  function balances() {
    var rows = state.members.map(function (m) { return { id: m.id, paid: 0, owed: 0, net: 0 }; });
    var by = {}; rows.forEach(function (r) { by[r.id] = r; });
    state.expenses.forEach(function (e) {
      if (e.status !== "logged" || e.usd_cents == null || !by[e.payer_id]) return;
      by[e.payer_id].paid += e.usd_cents;
      (e.split || []).forEach(function (s) { if (by[s.member_id]) by[s.member_id].owed += s.cents; });
    });
    rows.forEach(function (r) { r.net = r.paid - r.owed; });
    return rows;
  }

  function renderStats() {
    var logged = state.expenses.filter(function (e) { return e.status === "logged"; });
    $("statTotal").textContent = dollars(logged.reduce(function (s, e) { return s + (e.usd_cents || 0); }, 0));
    $("statCount").textContent = String(logged.length);
    $("statHeld").textContent = String(state.expenses.filter(function (e) { return e.status === "held"; }).length + (state.settlement && state.settlement.status === "waiting" ? 1 : 0));
  }

  function renderBalances() {
    var box = $("balances"); box.textContent = "";
    var rows = balances();
    var max = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.net); }).concat([1]));
    rows.forEach(function (r) {
      var pct = Math.round((Math.abs(r.net) / max) * 50);
      var cls = r.net > 0 ? "plus" : r.net < 0 ? "minus" : "";
      box.appendChild(el("li", null,
        el("div", null, el("div", { class: "name" }, avatar(r.id), memberName(r.id)), el("div", { class: "sub", text: "paid " + dollars(r.paid) + " · share " + dollars(r.owed) })),
        el("div", { class: "bar-track", "aria-hidden": "true" }, cls ? el("div", { class: "bar-fill " + cls, style: "width:" + pct + "%" }) : null),
        el("div", { class: "net " + cls, text: r.net > 0 ? "+" + dollars(r.net) : r.net < 0 ? dollars(r.net) : "even" })
      ));
    });
  }

  function renderSettle() {
    var s = state.settlement, body = $("settleBody"), status = $("settleStatus");
    body.textContent = "";
    if (!s) {
      status.className = "pill"; status.textContent = "Not drafted";
      body.appendChild(el("p", { class: "muted", text: "Send “settle up” in the chat. The draft waits for the organizer; only an approved settle-up is posted to the group's Discord." }));
      return;
    }
    status.className = "pill " + s.status; status.textContent = LABELS[s.status] || s.status;
    (s.transfers || []).forEach(function (t) {
      body.appendChild(el("div", { class: "transfer" }, el("span", null, memberName(t.from) + " → " + memberName(t.to)), el("b", { text: dollars(t.cents) })));
    });
    if (!(s.transfers || []).length) body.appendChild(el("p", { class: "muted", text: "Everyone is even." }));
    if (s.status === "posted") {
      body.appendChild(el("p", { class: "small muted", text: "Posted " + new Date(s.reviewed_at).toLocaleString() + " after the organizer approved it." }));
      body.appendChild(el("div", { class: "post-text", text: s.final_text }));
      if (CFG.discordInvite) body.appendChild(el("a", { href: CFG.discordInvite, target: "_blank", rel: "noopener", class: "small", text: "Open the group's Discord →" }));
    } else if (s.status === "waiting") {
      body.appendChild(el("p", { class: "small muted", text: "Drafted " + new Date(s.created_at).toLocaleString() + ". Nothing is posted until the organizer approves it." }));
    } else if (s.status === "rejected") {
      body.appendChild(el("p", { class: "small muted", text: "Rejected by the organizer: " + (s.reject_reason || "") + ". Nothing was posted." }));
    }
  }

  function renderLedger() {
    var box = $("ledger"); box.textContent = "";
    if (!state.expenses.length) { box.appendChild(el("li", { class: "empty", text: "No expenses yet. Send one in the chat." })); return; }
    state.expenses.slice().reverse().forEach(function (e) {
      var d = e.expense_date ? new Date(e.expense_date + "T12:00:00Z") : null;
      var isNew = !state.seen[e.id] && Object.keys(state.seen).length > 0;
      state.seen[e.id] = true;
      var split = (e.split || []).map(function (s) { return memberName(s.member_id); }).join(", ");
      var paid = e.payer_id ? "Paid by " + memberName(e.payer_id) + (split ? " · split: " + split : "") : "";
      var rate = e.rate && e.currency !== "USD" ? "1 " + e.currency + " = $" + Number(e.rate).toPrecision(4) + " (" + e.rate_date + ")" : "";
      // A held item says why it waits (the hold reason, not the "please add…" questions).
      var why = e.status === "held" ? String(e.status_reason || "").split(/(?<=\.)\s+/).filter(function (s) { return s && !/^Please add/.test(s); })[0] || "Waiting for the organizer." : "";
      box.appendChild(el("li", { class: isNew ? "new" : "" },
        el("div", { class: "date" }, el("span", { class: "mon", text: d ? d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) : "—" }), el("span", { class: "day", text: d ? String(d.getUTCDate()) : "?" })),
        el("div", null,
          el("div", { class: "title" }, e.description || (e.status === "held" ? "Flagged message" : "Expense"), e.status !== "logged" ? pill(e.status) : null),
          el("div", { class: "meta", text: [why, paid, rate].filter(Boolean).join(" · ") })),
        el("div", { class: "amt" }, el("b", { text: e.usd_cents != null ? dollars(e.usd_cents) : "—" }), e.currency !== "USD" && e.amount != null ? el("span", { text: money(e.amount, e.currency) }) : null)
      ));
    });
  }

  // ---------- organizer ----------
  function openDrawer() { $("scrim").hidden = false; $("drawer").hidden = false; (state.user ? $("closeDrawer") : $("email")).focus(); }
  function closeDrawer() { $("scrim").hidden = true; $("drawer").hidden = true; $("openOrganizer").focus(); }

  async function review(action, payload) {
    var session = (await sb.auth.getSession()).data.session;
    if (!session) { toast("Sign in again."); return null; }
    var res = await fetch(FN + "review", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: CFG.publishableKey, Authorization: "Bearer " + session.access_token },
      body: JSON.stringify(Object.assign({ action: action }, payload || {})),
    }).catch(function () { return null; });
    var body = res ? await res.json().catch(function () { return {}; }) : { ok: false, message: "Couldn't reach the review service." };
    toast(body.message || (body.ok ? "Done." : "Something went wrong."));
    await loadAll(); await loadOrganizer();
    return body;
  }

  async function loadOrganizer() {
    if (!state.user) return;
    var r = await Promise.all([
      sb.from("expenses").select("*").eq("status", "held").order("created_at"),
      sb.from("settlements").select("*").eq("status", "waiting").limit(1),
      sb.from("agent_runs").select("*").order("created_at", { ascending: false }).limit(40),
    ]);
    var held = r[0].data || [], waiting = (r[1].data || [])[0], runs = r[2].data || [];
    $("reviewCount").textContent = String(held.length + (waiting ? 1 : 0));
    var list = $("reviewList"); list.textContent = "";
    if (waiting) list.appendChild(settlementCard(waiting));
    held.forEach(function (e) { list.appendChild(expenseCard(e)); });
    if (!held.length && !waiting) list.appendChild(el("p", { class: "muted", text: "Nothing is waiting. Held expenses and settle-up drafts show up here." }));
    renderRuns(runs);
  }

  function settlementCard(s) {
    var text = el("textarea", { rows: "7", "aria-label": "Message to post" }); text.value = s.draft_text;
    var reason = el("input", { type: "text", placeholder: "Reason (needed to reject)", "aria-label": "Reason for rejecting" });
    var approve = el("button", { type: "button", text: "Approve & post to Discord" });
    var reject = el("button", { type: "button", class: "ghost", text: "Reject" });
    approve.addEventListener("click", async function () { approve.disabled = true; await review("approve_settlement", { id: s.id, text: text.value }); });
    reject.addEventListener("click", async function () { reject.disabled = true; await review("reject_settlement", { id: s.id, reason: reason.value }); reject.disabled = false; });
    var transfers = el("div", { class: "settle-body" });
    (s.transfers || []).forEach(function (t) { transfers.appendChild(el("div", { class: "transfer" }, el("span", null, memberName(t.from) + " → " + memberName(t.to)), el("b", { text: dollars(t.cents) }))); });
    return el("article", { class: "review-card" },
      el("h3", null, "Settle-up for the group", pill("waiting")),
      el("p", { class: "why", text: "Why it waits: posting reaches everyone in the group's Discord. Computed by code from " + s.expense_count + " logged expense(s), " + dollars(s.total_cents) + " in total. Held expenses aren't included." }),
      transfers,
      el("label", null, "Message that will be posted (you can edit it)", text),
      reason,
      el("div", { class: "row" }, approve, reject));
  }

  function expenseCard(e) {
    var reason = el("input", { type: "text", placeholder: "Reason (needed to reject)", "aria-label": "Reason for rejecting" });
    var approve = el("button", { type: "button", text: "Approve" });
    var reject = el("button", { type: "button", class: "ghost", text: "Reject" });
    approve.addEventListener("click", async function () { approve.disabled = true; await review("approve_expense", { id: e.id }); });
    reject.addEventListener("click", async function () { reject.disabled = true; await review("reject_expense", { id: e.id, reason: reason.value }); reject.disabled = false; });
    var summary = (e.description || "Expense") + " · paid by " + memberName(e.payer_id) +
      (e.amount != null ? " · " + money(e.amount, e.currency) : "") + (e.usd_cents != null ? " = " + dollars(e.usd_cents) : "");
    var memo = el("details", { class: "memo" }, el("summary", { text: "What the agent looked at" }));
    var ul = el("ul"); (e.agent_notes || []).forEach(function (n) { ul.appendChild(el("li", { text: n })); }); memo.appendChild(ul);
    return el("article", { class: "review-card" },
      el("h3", null, summary, pill("held")),
      el("p", { class: "why", text: "Why it waits: " + (e.status_reason || "flagged by the agent") }),
      el("p", { class: "original", text: e.message }),
      memo,
      reason,
      el("div", { class: "row" }, approve, reject));
  }

  function cost(run) {
    var p = PRICES[run.model]; if (!p) return 0;
    return (run.input_tokens * p[0] + run.output_tokens * p[1] + (run.cache_read_tokens || 0) * p[2] + (run.cache_write_tokens || 0) * p[3]) / 1e6;
  }
  function renderRuns(runs) {
    var tbody = $("runRows"); tbody.textContent = "";
    runs.forEach(function (r) {
      tbody.appendChild(el("tr", null,
        el("td", { text: new Date(r.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) }),
        el("td", { text: r.model.replace("claude-", "") + (r.dry_run ? " (test)" : "") }),
        el("td", { text: r.status }),
        el("td", { text: (r.ms / 1000).toFixed(1) }),
        el("td", { text: (r.input_tokens + (r.cache_read_tokens || 0) + (r.cache_write_tokens || 0)) + " / " + r.output_tokens + ((r.cache_read_tokens || 0) ? " (" + r.cache_read_tokens + " cached)" : "") }),
        el("td", { text: "$" + cost(r).toFixed(5) })));
    });
    var box = $("runSummary"); box.textContent = "";
    Object.keys(PRICES).forEach(function (m) {
      var rs = runs.filter(function (r) { return r.model === m && r.ok; });
      if (!rs.length) return;
      var avgS = rs.reduce(function (s, r) { return s + r.ms; }, 0) / rs.length / 1000;
      var avgC = rs.reduce(function (s, r) { return s + cost(r); }, 0) / rs.length;
      box.appendChild(el("div", null, el("b", { text: avgS.toFixed(1) + " s · $" + avgC.toFixed(5) }), m.replace("claude-", "") + " avg per call (" + rs.length + ")"));
    });
  }

  async function onAuth() {
    var session = (await sb.auth.getSession()).data.session;
    state.user = session ? session.user : null;
    $("signIn").hidden = Boolean(state.user);
    $("orgArea").hidden = !state.user;
    if (state.user) { $("whoEmail").textContent = "Signed in as " + state.user.email; loadOrganizer(); }
  }

  // ---------- wiring ----------
  function wire() {
    $("composer").addEventListener("submit", function (ev) { ev.preventDefault(); send($("message").value); });
    $("message").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); if (!$("send").disabled) send($("message").value); }
    });
    document.querySelectorAll("[data-say]").forEach(function (b) {
      b.addEventListener("click", function () { if (!$("send").disabled) send(b.getAttribute("data-say")); });
    });
    $("newChat").addEventListener("click", function () { startSession(true); toast("New chat started. The trip ledger is kept."); });
    $("refresh").addEventListener("click", loadAll);
    $("openOrganizer").addEventListener("click", openDrawer);
    $("closeDrawer").addEventListener("click", closeDrawer);
    $("scrim").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !$("drawer").hidden) closeDrawer(); });
    $("signIn").addEventListener("submit", async function (ev) {
      ev.preventDefault();
      $("signInError").hidden = true;
      var r = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
      if (r.error) { $("signInError").textContent = r.error.message; $("signInError").hidden = false; return; }
      $("password").value = "";
      onAuth();
    });
    $("signOut").addEventListener("click", async function () { await sb.auth.signOut(); onAuth(); });
    document.querySelectorAll(".tab").forEach(function (t) {
      t.addEventListener("click", function () {
        document.querySelectorAll(".tab").forEach(function (x) { x.setAttribute("aria-selected", String(x === t)); });
        document.querySelectorAll(".tabpanel").forEach(function (p) { p.hidden = p.getAttribute("data-panel") !== t.getAttribute("data-tab"); });
      });
    });
    $("resetTrip").addEventListener("click", function () {
      if (window.confirm("Reset the demo trip? This deletes every expense, chat and settle-up.")) {
        review("reset").then(function () { startSession(true); });
      }
    });
  }

  wire();
  loadAll().then(function () { startSession(false); });
  onAuth();
  setInterval(function () { if (!document.hidden) loadAll(); }, 20000);
})();
