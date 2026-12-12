// ProveIt website. Reads the database directly (read-only, through row-level security) and sends every change
// through the two Edge Functions: "prove" (the AI judges a photo) and "bets" (everything else, fixed code).
// All user text is rendered with textContent, never as HTML.
(function () {
  "use strict";
  var CFG = window.PROVEIT_CONFIG;
  var sb = window.supabase.createClient(CFG.supabaseUrl, CFG.publishableKey);
  var FN = CFG.supabaseUrl + "/functions/v1/";
  var START = 100;
  var COLORS = { CHRISTIAN: "#6d5dfc", THEO: "#ff8a5c" };
  var LABELS = {
    waiting_friend: "Waiting for friend", live: "Live", results: "Needs approval", settled: "Settled", called_off: "Called off",
    passed: "Passed", failed: "Failed", held: "Held for friend", counted: "Counted by friend", not_counted: "Not counted", reused: "Reused photo",
  };
  var WINDOWS = [[2, "2 min", "test"], [60, "1 hour"], [720, "12 hours"], [1440, "24 hours"], [2880, "48 hours"]];
  var GOALS = [
    // [goal, glyph, what the photo must show (the AI identifies it by sight)]
    ["Finish a full water bottle", "droplet", "a water bottle"], ["Eat a real meal today", "coffee", "a plate of food"],
    ["Go for a walk outside", "sun", "an outdoor street, path or trail"], ["Read 10 pages", "book", "an open book"],
    ["Hit the gym", "activity", "gym equipment"], ["Make your bed", "moon", "a neatly made bed"],
  ];
  var WORDS = ["MANGO", "TIGER", "COMET", "PANDA", "MAPLE", "ROCKET", "LEMON", "OTTER", "CEDAR", "BISON"];
  var state = { players: [], bets: [], proofs: [], ledger: [], log: [], logOk: true, logFilter: "all", tab: "active", windowMin: 1440, proof: "code", open: {}, pending: {}, busy: false };

  // ---------- Icons (inline SVG, stroke style) ----------
  var ICONS = {
    check: ["M20 6 9 17l-5-5"], eye: ["M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z", "c12,12,3"], x: ["M18 6 6 18", "M6 6l12 12"], clock: ["c12,12,10", "M12 6v6l4 2"],
    camera: ["M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z", "c12,13,4"],
    award: ["c12,8,7", "M8.21 13.89 7 23l5-3 5 3-1.21-9.12"], droplet: ["M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"],
    coffee: ["M18 8h1a4 4 0 0 1 0 8h-1", "M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z", "M6 1v3", "M10 1v3", "M14 1v3"],
    sun: ["c12,12,5", "M12 1v2", "M12 21v2", "M4.22 4.22l1.42 1.42", "M18.36 18.36l1.42 1.42", "M1 12h2", "M21 12h2", "M4.22 19.78l1.42-1.42", "M18.36 5.64l1.42-1.42"],
    book: ["M4 19.5A2.5 2.5 0 0 1 6.5 17H20", "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"],
    activity: ["M22 12h-4l-3 9L9 3l-3 9H2"], moon: ["M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"],
    shuffle: ["M16 3h5v5", "M4 20 21 3", "M21 16v5h-5", "M15 15l6 6", "M4 4l5 5"], zap: ["M13 2 3 14h9l-1 8 10-12h-9l1-8z"],
    alert: ["M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z", "M12 9v4", "M12 17h.01"],
    refresh: ["M23 4v6h-6", "M1 20v-6h6", "M3.51 9a9 9 0 0 1 14.85-3.36L23 10", "M1 14l4.64 4.36A9 9 0 0 0 20.49 15"],
    send: ["M22 2 11 13", "M22 2l-7 20-4-9-9-4 20-7z"], message: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"],
    shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"], image: ["M3 3h18v18H3z", "c8.5,8.5,1.5", "M21 15l-5-5L5 21"],
    users: ["M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "c9,7,4", "M23 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
    flag: ["M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z", "M4 22v-7"], target: ["c12,12,10", "c12,12,6", "c12,12,2"],
    flame: ["M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"],
    star: ["M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"],
    trophy: ["M6 9H4.5a2.5 2.5 0 0 1 0-5H6", "M18 9h1.5a2.5 2.5 0 0 0 0-5H18", "M4 22h16", "M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22", "M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22", "M18 2H6v7a6 6 0 0 0 12 0V2z"],
    lock: ["M5 11h14v10H5z", "M7 11V7a5 5 0 0 1 10 0v4"], list: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  };
  function icon(name) {
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true");
    s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2");
    s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    (ICONS[name] || ICONS.target).forEach(function (d) {
      var n;
      if (d.charAt(0) === "c") { var p = d.slice(1).split(","); n = document.createElementNS(NS, "circle"); n.setAttribute("cx", p[0]); n.setAttribute("cy", p[1]); n.setAttribute("r", p[2]); }
      else { n = document.createElementNS(NS, "path"); n.setAttribute("d", d); }
      s.appendChild(n);
    });
    return s;
  }
  // Goal glyphs: tiny line drawings of what proving each goal looks like (a fill line, a route, tally marks), not icons.
  var GLYPHS = {
    droplet: '<rect x="12.5" y="5" width="15" height="30" rx="5"/><g class="g-fill"><path d="M12.5 19c2.5-1.6 5-1.6 7.5 0s5 1.6 7.5 0V30a5 5 0 0 1-5 5h-5a5 5 0 0 1-5-5z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M12.5 19c2.5-1.6 5-1.6 7.5 0s5 1.6 7.5 0"/></g><path d="M31 11h2.5M31 17h2.5M31 23h2.5M31 29h2.5" stroke-opacity=".45"/>',
    coffee: '<circle cx="20" cy="20" r="13" pathLength="30" stroke-dasharray="9 1" stroke-opacity=".28" transform="rotate(-84 20 20)"/><circle cx="20" cy="20" r="13" pathLength="30" stroke-dasharray="9 1 9 11" stroke-width="3" transform="rotate(-84 20 20)"/><circle cx="20" cy="20" r="6" stroke-opacity=".35"/>',
    sun: '<path class="g-route" d="M8 32c5-1 6-7 11-8s6-8 13-15" stroke-dasharray="0 3.6" stroke-width="2.4"/><circle cx="8" cy="32" r="2.2"/><circle cx="32" cy="9" r="3" fill="currentColor" stroke="none"/>',
    book: '<path d="M5.5 33h29" stroke-opacity=".4"/><path d="M7.0 22V33M9.9 27V33M12.8 27V33M15.7 27V33M18.6 22V33M21.4 27V33M24.3 27V33M27.2 27V33M30.1 27V33M33.0 22V33" stroke-width="1.7"/><path d="M33 14l-3.2-5h6.4z" fill="currentColor" stroke="none"/><path d="M7 16.5h14" stroke-width="1.7" stroke-opacity=".35"/><path d="M7 11.5h20" stroke-width="1.7" stroke-opacity=".2"/>',
    activity: '<path d="M9 10v20M13.5 10v20M18 10v20M22.5 10v20" /><path d="M6 25.5 25.5 14" stroke-width="2"/><path d="M29 10v20M33.5 10v20" stroke-opacity=".4"/>',
    moon: '<rect x="7" y="7" width="26" height="27" rx="3.5"/><rect x="11" y="10.5" width="18" height="5" rx="2.5" stroke-opacity=".5"/><path d="M7 20h26" /><path d="M7 20h26v10.5a3.5 3.5 0 0 1-3.5 3.5h-19A3.5 3.5 0 0 1 7 30.5z" fill="currentColor" fill-opacity=".16" stroke="none"/>',
    dice: '<rect x="7.5" y="7.5" width="7" height="7" rx="1.6"/><rect x="16.5" y="7.5" width="7" height="7" rx="1.6"/><rect x="25.5" y="7.5" width="7" height="7" rx="1.6" fill="currentColor"/><rect x="7.5" y="16.5" width="7" height="7" rx="1.6"/><rect x="16.5" y="16.5" width="7" height="7" rx="1.6" fill="currentColor"/><rect x="25.5" y="16.5" width="7" height="7" rx="1.6"/><rect x="7.5" y="25.5" width="7" height="7" rx="1.6" fill="currentColor"/><rect x="16.5" y="25.5" width="7" height="7" rx="1.6"/><rect x="25.5" y="25.5" width="7" height="7" rx="1.6"/>',
    target: '<circle cx="20" cy="20" r="12" stroke-opacity=".25"/><circle cx="20" cy="20" r="12" pathLength="100" stroke-dasharray="68 100" stroke-width="3" transform="rotate(-90 20 20)"/><circle cx="20" cy="20" r="2.2" fill="currentColor" stroke="none"/>',
  };
  function gic(name, cls) {
    var s = el("span", { class: (cls || "") + " glyph", "aria-hidden": "true" });
    s.innerHTML = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + (GLYPHS[name] || GLYPHS.target) + "</svg>";
    s.style.setProperty("--gc", GOAL_COLORS[name] || GOAL_COLORS.target);
    return s;
  }
  function ic(name, cls) { var s = el("span", { class: cls || "" }); s.setAttribute("data-icon", name); s.appendChild(icon(name)); return s; }
  var GOAL_COLORS = { droplet: "#2f8fd8", coffee: "#d9822b", sun: "#2f9e6e", book: "#7a5cf0", activity: "#e0485a", moon: "#4f6bd8", target: "#6d5dfc", dice: "#c2569b" };
  function goalColor(goal) { return GOAL_COLORS[goalIcon(goal)] || "#6d5dfc"; }
  // Count a number up from its current value (skipped for reduced motion).
  function countTo(node, to, suffix) {
    suffix = suffix || "";
    var from = parseInt(node.textContent, 10);
    if (isNaN(from) || from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { node.textContent = to + suffix; return; }
    var t0 = performance.now(), dur = 700;
    (function step(t) {
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      node.textContent = Math.round(from + (to - from) * e) + suffix;
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  function goalIcon(goal) {
    var g = (goal || "").toLowerCase();
    if (/\b(game|games|chess|board game|cards)\b/.test(g)) return "dice";
    if (/water|bottle|drink|hydrat/.test(g)) return "droplet";
    if (/\b(meal|eat|eating|food|lunch|dinner|breakfast|cook|snack)\b/.test(g)) return "coffee";
    if (/walk|outside|steps|hike/.test(g)) return "sun";
    if (/read|book|page|study|homework/.test(g)) return "book";
    if (/gym|workout|push|lift|run|exercise|sport/.test(g)) return "activity";
    if (/bed|sleep|wake/.test(g)) return "moon";
    return "target";
  }

  // ---------- Small helpers ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k]; else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) n.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      n.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
    }
    return n;
  }
  function on(node, ev, fn) { node.addEventListener(ev, fn); return node; }
  function name(id) { var p = state.players.find(function (x) { return x.id === id; }); return p ? p.name : id; }
  function me() { return localStorage.getItem("pi.me") || "CHRISTIAN"; }
  function other(id) { var p = state.players.find(function (x) { return x.id !== id; }); return p ? p.id : ""; }
  function pill(s) { return el("span", { class: "pill " + s, text: LABELS[s] || s }); }
  function avatar(id, lg) { return el("span", { class: "avatar" + (lg ? " lg" : ""), style: "background:" + (COLORS[id] || "#888"), "aria-hidden": "true", text: name(id).charAt(0) }); }
  function windowLabel(m) { var w = WINDOWS.find(function (x) { return x[0] === m; }); return w ? w[1] + (w[2] ? " (test)" : "") : m + " min"; }
  function balance(id) { return state.ledger.filter(function (r) { return r.player_id === id; }).reduce(function (s, r) { return s + r.amount; }, 0); }
  function pairPot() { return state.ledger.filter(function (r) { return r.pair; }).reduce(function (s, r) { return s + r.amount; }, 0); }
  function potOf(b) { return b.stake * 2 + (b.rollover_in || 0); }
  function ago(iso) {
    var s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (s < 45) return "just now"; if (s < 3600) return Math.round(s / 60) + "m ago"; if (s < 86400) return Math.round(s / 3600) + "h ago";
    return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
  }
  function left(deadline) {
    var ms = Date.parse(deadline) - Date.now();
    if (ms <= 0) return "Time's up";
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? h + "h " + m + "m" : m ? m + "m " + (sec < 10 ? "0" : "") + sec + "s" : sec + "s";
  }
  var toastTimer;
  function toast(text, kind) {
    var t = $("toast"); t.textContent = text; t.className = "toast" + (kind ? " " + kind : ""); t.hidden = false;
    t.style.animation = "none"; void t.offsetWidth; t.style.animation = "";
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, kind === "error" ? 7000 : 5000);
  }
  function confetti() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var box = $("confetti"), colors = ["#6d5dfc", "#ff8a5c", "#1fa774", "#f6c343", "#3fa9f5"];
    for (var i = 0; i < 60; i++) {
      var p = el("i", { style: "left:" + (Math.random() * 100) + "%;background:" + colors[i % colors.length] + ";--dx:" + Math.round(Math.random() * 160 - 80) + "px;--rot:" +
        Math.round(Math.random() * 720 - 360) + "deg;animation-delay:" + (Math.random() * 0.25).toFixed(2) + "s;animation-duration:" + (1.3 + Math.random() * 0.9).toFixed(2) + "s" });
      box.appendChild(p);
    }
    setTimeout(function () { box.textContent = ""; }, 2600);
  }

  // ---------- Server calls ----------
  async function call(fn, body) {
    var res = await fetch(FN + fn, { method: "POST", headers: { apikey: CFG.publishableKey, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    var data = await res.json().catch(function () { return { ok: false, message: "The server didn't answer (HTTP " + res.status + ")." }; });
    if (!data.ok) throw new Error(data.message || "Something went wrong.");
    return data;
  }
  function niceTimes(msg) {
    return String(msg).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, function (iso) { return new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }); });
  }
  async function act(body, btn) {
    if (btn) btn.disabled = true;
    try {
      var r = await call("bets", Object.assign({ player: me() }, body));
      toast(niceTimes(r.message), body.action === "approve" ? "good" : "");
      
      await load(); return r;
    } catch (e) { toast(e.message, "error"); if (btn) btn.disabled = false; }
  }

  async function load() {
    var r = await Promise.all([
      sb.from("pi_players").select("*").order("sort"),
      sb.from("pi_bets").select("*").order("created_at", { ascending: false }).limit(60),
      sb.from("pi_proofs").select("*").order("created_at"),
      sb.from("pi_ledger").select("player_id, pair, amount, kind, created_at"),
      sb.from("pi_log").select("*").order("bet_date", { ascending: false }).order("id", { ascending: false }).limit(300),
    ]);
    if (r[0].error) { toast("Couldn't load the bets. Check your connection.", "error"); return; }
    state.players = r[0].data || []; state.bets = r[1].data || []; state.proofs = r[2].data || []; state.ledger = r[3].data || [];
    state.logOk = !r[4].error; state.log = r[4].data || [];
    render();
  }

  // ---------- Render: top of page ----------
  function render() {
    renderPicker(); renderStats(); renderBoard(); renderBuilder(); renderFeed(); renderBets(); renderLog(); tick();
  }
  function renderPicker() {
    var picker = $("picker"); picker.textContent = "";
    state.players.forEach(function (p) {
      picker.appendChild(on(el("button", { type: "button", class: "person", role: "radio", "aria-checked": String(p.id === me()) }, avatar(p.id), p.name), "click", function () {
        localStorage.setItem("pi.me", p.id); render(); toast("You're now " + p.name + ".");
      }));
    });
  }
  function renderStats() {
    var judged = state.proofs.length, good = state.proofs.filter(function (p) { return p.status === "passed" || p.status === "counted"; }).length;
    var inPlay = state.bets.reduce(function (s, b) {
      return s + (b.status === "waiting_friend" ? b.stake : b.status === "live" || b.status === "results" ? potOf(b) : 0);
    }, 0) + Math.max(0, pairPot());
    countTo($("sBets"), state.bets.length); countTo($("sPhotos"), judged);
    if (judged) countTo($("sRate"), Math.round((good / judged) * 100), "%"); else $("sRate").textContent = "–";
    countTo($("sPlay"), inPlay);
  }
  // ---------- Game layer: XP, levels, streaks, badges (all from the permanent bet log) ----------
  function provedIn(row, id) {
    if (row.player_a !== id && row.player_b !== id) return null;
    var flag = row.player_a === id ? row.a_proved : row.b_proved;
    if (flag === true || flag === false) return flag;
    return row.outcome === "both_done" || (row.outcome === "one_won" && row.winner === id);
  }
  function gameOf(id) {
    var rows = state.log.filter(function (r) { return r.outcome !== "called_off" && (r.player_a === id || r.player_b === id); });
    var chron = rows.slice().sort(function (x, y) { return (x.bet_date < y.bet_date ? -1 : x.bet_date > y.bet_date ? 1 : x.id - y.id); });
    var proven = 0, wins = 0, losses = 0, streak = 0, best = 0;
    chron.forEach(function (r) {
      var ok = provedIn(r, id);
      if (ok) { proven++; streak++; best = Math.max(best, streak); } else streak = 0;
      if (r.outcome === "one_won") { if (r.winner === id) wins++; else losses++; }
    });
    var xp = proven * 20 + wins * 30;
    var badges = [
      ["First proof", "check", proven >= 1, "Prove one goal"], ["Hat trick", "flame", best >= 3, "Prove 3 bets in a row"],
      ["Winner", "trophy", wins >= 1, "Win a bet"], ["Iron will", "star", proven >= 5, "Prove 5 goals"],
    ];
    return { proven: proven, wins: wins, losses: losses, streak: streak, best: best, played: chron.length, xp: xp,
      level: Math.floor(xp / 100) + 1, into: xp % 100, badges: badges };
  }
  function renderBoard() {
    var v = $("versus"); v.textContent = "";
    var ps = state.players.slice(0, 2);
    function card(p) {
      var bal = balance(p.id), d = bal - START, g = gameOf(p.id);
      return el("div", { class: "player" + (p.id === me() ? " is-me" : ""), style: "--c:" + (COLORS[p.id] || "#888") },
        el("div", { class: "player-head" },
          el("div", { class: "ring sm", style: "--p:1" }, el("span", { text: p.name.charAt(0) })),
          el("div", null, el("b", { text: p.name }), el("span", { class: "lvl", text: g.played + " finished bet" + (g.played === 1 ? "" : "s") }))),
        el("div", null, el("span", { class: "credits", text: String(bal) }, el("small", { text: "credits" })),
          d ? el("span", { class: "delta " + (d > 0 ? "up" : "down"), text: (d > 0 ? "+" : "") + d }) : null),
        el("div", { class: "pstats" },
          el("div", null, el("b", { text: g.wins + "–" + g.losses }), el("span", { text: "Won–lost" })),
          el("div", null, el("b", { text: String(g.proven) }), el("span", { text: "Goals proven" })),
          el("div", null, el("b", { text: String(g.streak) }), el("span", { text: "Proven in a row" }))));
    }
    if (ps[0]) v.appendChild(card(ps[0]));
    v.appendChild(el("div", { class: "pot" }, el("span", { class: "vs", text: "vs" }),
      el("div", { class: "pot-box" }, el("b", { text: String(Math.max(0, pairPot())) }), el("span", { text: "Rollover pot" }))));
    if (ps[1]) v.appendChild(card(ps[1]));
    if (ps.length === 2) {
      var a = gameOf(ps[0].id), b = gameOf(ps[1].id), line = $("rivalLine");
      line.textContent = !a.played ? "No finished bets yet. Make the first one." :
        a.wins === b.wins ? "All square at " + a.wins + "–" + b.wins + " in bets won · " + a.played + " finished" :
        (a.wins > b.wins ? ps[0].name : ps[1].name) + " is ahead " + Math.max(a.wins, b.wins) + "–" + Math.min(a.wins, b.wins) + " in bets won · " + a.played + " finished";
    }
  }

  // ---------- Bet log (permanent) ----------
  var OUTCOME = { both_done: ["Both did it", "pass"], one_won: ["won", "win"], both_missed: ["Nobody did it", "roll"], called_off: ["Called off", "off"] };
  function outcomeText(r) { return r.outcome === "one_won" ? name(r.winner) + " won" : OUTCOME[r.outcome][0]; }
  var logReady = false;
  function renderLog() {
    if (!logReady) {
      logReady = true;
      var seg = $("logFilter");
      [["all", "All"], ["app", "In app"], ["manual", "Added by hand"]].forEach(function (f) {
        seg.appendChild(on(el("button", { type: "button", role: "radio", "data-f": f[0], text: f[1] }), "click", function () { state.logFilter = f[0]; renderLog(); }));
      });
      $("lgDate").value = new Date().toLocaleDateString("en-CA");
      $("lgDate").max = new Date().toLocaleDateString("en-CA");
    }
    var sel = $("lgOutcome"), keep = sel.value, mine = me(), them = other(mine);
    sel.textContent = "";
    [["one_won:" + mine, "I won (" + name(mine) + ")"], ["one_won:" + them, name(them) + " won"], ["both_done", "We both did it"], ["both_missed", "Neither of us did it"], ["called_off", "Called off"]]
      .forEach(function (o) { sel.appendChild(el("option", { value: o[0], text: o[1] })); });
    if (keep && Array.prototype.some.call(sel.options, function (o) { return o.value === keep; })) sel.value = keep;

    Array.prototype.forEach.call($("logFilter").children, function (b) { b.setAttribute("aria-checked", String(b.getAttribute("data-f") === state.logFilter)); });
    var rows = state.log.filter(function (r) { return state.logFilter === "all" || r.source === state.logFilter; });
    var sum = $("logSum"); sum.textContent = "";
    var all = state.log.filter(function (r) { return r.outcome !== "called_off"; });
    var stakes = all.reduce(function (t, r) { return t + (r.pot || r.stake * 2); }, 0);
    [[String(state.log.length), "Bets logged"]].concat(state.players.slice(0, 2).map(function (p) {
      return [String(all.filter(function (r) { return r.outcome === "one_won" && r.winner === p.id; }).length), p.name + " wins"];
    })).concat([[String(all.filter(function (r) { return r.outcome === "both_done"; }).length), "Both did it"], [String(stakes), "Credits bet in total"]])
      .forEach(function (x) { sum.appendChild(el("div", null, el("b", { text: x[0] }), el("span", { text: x[1] }))); });

    var list = $("logList"); list.textContent = "";
    if (!state.logOk) { list.appendChild(el("li", { class: "log-empty" }, ic("alert"), "The bet log isn't connected yet.")); return; }
    if (!rows.length) { list.appendChild(el("li", { class: "log-empty" }, ic("list"), state.log.length ? "Nothing in this filter." : "No bets logged yet. Finish a bet or add a past one.")); return; }
    rows.forEach(function (r) {
      var o = OUTCOME[r.outcome] || ["", ""], dt = new Date(r.bet_date + "T12:00:00");
      list.appendChild(el("li", { class: "log-row" },
        el("div", { class: "log-date" }, el("b", { text: String(dt.getDate()) }), el("span", { text: dt.toLocaleDateString([], { month: "short" }) })),
        el("div", { class: "log-main" },
          el("b", null, gic(goalIcon(r.goal), "log-ic"), r.goal),
          el("span", { class: "muted small" }, el("span", { class: "stack" }, avatar(r.player_a), avatar(r.player_b)),
            name(r.player_a) + " vs " + name(r.player_b) + " · " + r.stake + " each" + (r.note ? " · " + r.note : ""))),
        el("div", { class: "log-end" },
          el("span", { class: "out " + o[1] }, r.outcome === "one_won" ? avatar(r.winner) : null, outcomeText(r)),
          el("span", { class: "src", text: r.source === "app" ? "In app · pot " + r.pot : "Added by hand" }))));
    });
  }

  // ---------- New bet builder ----------
  var builderReady = false;
  function renderBuilder() {
    var f = $("friend"), keep = f.value; f.textContent = "";
    state.players.filter(function (p) { return p.id !== me(); }).forEach(function (p) { f.appendChild(el("option", { value: p.id, text: p.name })); });
    if (keep && keep !== me()) f.value = keep;
    if (!builderReady) {
      builderReady = true;
      var chips = $("goalChips");
      GOALS.forEach(function (g) {
        chips.appendChild(on(el("button", { type: "button", class: "chip tile", style: "--gc:" + (GOAL_COLORS[g[1]] || "#6d5dfc") }, gic(g[1], "tile-ic"), g[0]), "click", function () { $("goal").value = g[0]; $("mustShow").value = g[2] || ""; $("goal").focus(); summary(); }));
      });
      var sc = $("stakeChips");
      [5, 10, 25, 50].forEach(function (n) {
        sc.appendChild(on(el("button", { type: "button", role: "radio", class: "coin", "data-n": n, text: String(n) }), "click", function () { $("stake").value = n; summary(); }));
      });
      var seg = $("windowSeg");
      WINDOWS.forEach(function (w) {
        seg.appendChild(on(el("button", { type: "button", role: "radio", "data-m": w[0], text: w[1] + (w[2] ? " · test" : "") }), "click", function () { state.windowMin = w[0]; summary(); }));
      });
      Array.prototype.forEach.call($("proofSeg").children, function (b) {
        on(b, "click", function () { state.proof = b.getAttribute("data-p"); summary(); $(state.proof === "code" ? "code" : "mustShow").focus(); });
      });
      on($("dice"), "click", function () { $("code").value = WORDS[Math.floor(Math.random() * WORDS.length)] + (10 + Math.floor(Math.random() * 90)); summary(); });
      ["goal", "stake", "code", "mustShow", "friend"].forEach(function (id) { on($(id), "input", summary); });
    }
    summary();
  }
  function summary() {
    var stake = Math.max(0, Math.min(100, Math.floor(Number($("stake").value) || 0)));
    Array.prototype.forEach.call($("stakeChips").children, function (b) { b.setAttribute("aria-checked", String(Number(b.getAttribute("data-n")) === stake)); });
    Array.prototype.forEach.call($("windowSeg").children, function (b) { b.setAttribute("aria-checked", String(Number(b.getAttribute("data-m")) === state.windowMin)); });
    Array.prototype.forEach.call($("proofSeg").children, function (b) { b.setAttribute("aria-checked", String(b.getAttribute("data-p") === state.proof)); });
    $("codeField").hidden = state.proof !== "code"; $("mustField").hidden = state.proof !== "must";
    var friend = $("friend").value, roll = Math.max(0, pairPot()), s = $("summary"); s.textContent = "";
    if (!friend || !stake) return;
    var goal = $("goal").value.trim() || "Your goal here", code = $("code").value.trim().toUpperCase() || "RANDOM";
    s.style.setProperty("--gc", goalColor(goal));
    s.appendChild(el("div", { class: "tk-top" }, el("span", { class: "tk-label" }, ic("zap"), "Bet preview"), el("span", { class: "tk-time", text: windowLabel(state.windowMin) })));
    s.appendChild(el("div", { class: "tk-duel" },
      el("div", { class: "tk-p" }, avatar(me(), true), el("b", { text: name(me()) }), el("small", { text: "stakes " + stake + " now" })),
      el("div", { class: "tk-pot" }, el("small", { text: "Pot" }), el("b", { text: String(stake * 2 + roll) }), roll ? el("small", { text: "+" + roll + " rollover" }) : null),
      el("div", { class: "tk-p" }, avatar(friend, true), el("b", { text: name(friend) }), el("small", { text: "stakes " + stake + " to accept" }))));
    s.appendChild(el("div", { class: "tk-goal" }, gic(goalIcon(goal), "tk-gic"), el("b", { text: goal }), state.proof === "code" ? el("span", { class: "tk-code", text: code }) : null));
    var must = $("mustShow").value.trim() || "Type what the photo must show";
    if (state.proof === "must") s.appendChild(el("div", { class: "tk-must" }, el("small", { text: "Photo must show" }), el("b", { text: must }), el("span", { text: "AI checks by sight" })));
    s.appendChild(el("p", { class: "tk-foot", text: "You have " + balance(me()) + " credits · play credits, not real money" }));
  }

  // ---------- Activity feed ----------
  function renderFeed() {
    var ev = [];
    state.bets.forEach(function (b) {
      var g = "“" + b.goal + "”";
      ev.push({ t: b.created_at, ic: "flag", cls: "", parts: [name(b.player_a), " bet ", name(b.player_b), " · " + g + " · " + b.stake + " each"] });
      if (b.accepted_at) ev.push({ t: b.accepted_at, ic: "users", cls: "money", parts: [name(b.player_b), " accepted · pot " + potOf(b) + (b.rollover_in ? " with rollover" : "")] });
      if (b.settled_at && b.status === "settled") {
        var p = b.proposal || {}, txt = p.outcome === "both_done" ? "Both proved it · stakes returned" : p.outcome === "one_won" ? name(p.payouts[0].player) + " won " + p.total + " credits" : "Nobody proved it · " + p.total + " rolled over";
        ev.push({ t: b.settled_at, ic: p.outcome === "both_missed" ? "refresh" : "award", cls: p.outcome === "both_missed" ? "roll" : "money", parts: [txt, " · approved by ", name(b.approved_by)] });
      }
      if (b.settled_at && b.status === "called_off") ev.push({ t: b.settled_at, ic: "x", cls: "fail", parts: [g + " called off"] });
    });
    state.proofs.forEach(function (p) {
      var b = state.bets.find(function (x) { return x.id === p.bet_id; });
      var cls = p.status === "passed" || p.status === "counted" ? "pass" : p.status === "held" ? "held" : "fail";
      var icn = cls === "pass" ? "check" : cls === "held" ? "alert" : "x";
      ev.push({ t: p.created_at, ic: icn, cls: cls, parts: [name(p.player_id), "'s photo: " + (LABELS[p.status] || p.status).toLowerCase() + (b ? " · " + b.goal : "")] });
    });
    ev.sort(function (a, b) { return Date.parse(b.t) - Date.parse(a.t); });
    var ol = $("events"); ol.textContent = "";
    if (!ev.length) { ol.appendChild(el("li", { class: "empty-ev", text: "Nothing yet. Make the first bet." })); return; }
    ev.slice(0, 14).forEach(function (e) {
      var p = el("p"); e.parts.forEach(function (x, i) { p.appendChild(i === 0 || (i === 2 && e.parts.length > 3) ? el("b", { text: x }) : document.createTextNode(x)); });
      ol.appendChild(el("li", null, ic(e.ic, "ev-ic " + e.cls), el("div", null, p, el("time", { datetime: e.t, text: ago(e.t) }))));
    });
  }

  // ---------- Bets ----------
  function isActive(b) { return b.status === "waiting_friend" || b.status === "live" || b.status === "results"; }
  function renderBets() {
    var active = state.bets.filter(isActive), done = state.bets.filter(function (b) { return !isActive(b); });
    $("nActive").textContent = active.length; $("nDone").textContent = done.length;
    $("tabActive").setAttribute("aria-selected", String(state.tab === "active")); $("tabDone").setAttribute("aria-selected", String(state.tab === "done"));
    var list = state.tab === "active" ? active : done, box = $("betsList"); box.textContent = "";
    if (!list.length) {
      box.appendChild(state.tab === "active"
        ? el("div", { class: "empty" }, ic("flag"), el("b", { text: "No active bets" }), el("span", { text: "Pick a goal above and make a bet with your friend." }),
            el("a", { class: "btn", href: "#make", text: "Make a bet" }))
        : el("div", { class: "empty" }, ic("clock"), el("b", { text: "No finished bets yet" }), el("span", { text: "Settled and called-off bets show up here." })));
      return;
    }
    list.forEach(function (b) { box.appendChild(betCard(b)); });
  }

  function timeline(b) {
    var steps = ["Accepted", "Proving", "Approval", "Settled"];
    var idx = { waiting_friend: 0, live: 1, results: 2, settled: 4, called_off: 4 }[b.status];
    return el.apply(null, ["ol", { class: "timeline", "aria-label": "Progress" }].concat(steps.map(function (s, i) {
      return el("li", { class: i < idx ? "done" : i === idx ? "now" : "", text: s });
    })));
  }

  function betCard(b) {
    var proofs = state.proofs.filter(function (p) { return p.bet_id === b.id; });
    var inBet = me() === b.player_a || me() === b.player_b;
    var history = !isActive(b), compact = history && !state.open[b.id];
    var card = el("article", { class: "bet st-" + b.status + (b.status === "live" ? " is-live" : "") + (compact ? " compact" : ""), "aria-label": b.goal, style: "--gc:" + goalColor(b.goal) });

    card.appendChild(el("div", { class: "bet-head" },
      el("div", { class: "goal" }, gic(goalIcon(b.goal), "goal-ic"),
        el("div", null, el("h3", { text: b.goal }),
          el("p", { class: "meta" }, el("span", { class: "stack" }, avatar(b.player_a), avatar(b.player_b)), name(b.player_a) + " vs " + name(b.player_b) + " · " + b.stake + " each · " + windowLabel(b.window_minutes)))),
      pill(b.status)));

    if (b.status !== "called_off") card.appendChild(timeline(b));

    var timeBox;
    if (b.status === "live") {
      var total = b.window_minutes * 60000, rem = Math.max(0, Date.parse(b.deadline) - Date.now()), pct = Math.round((rem / total) * 100);
      timeBox = el("div", { class: "stat" }, el("b", { class: "clock", "data-deadline": b.deadline, "data-total": total, text: left(b.deadline) }), el("span", { text: "Left to prove it" }),
        el("div", { class: "bar" + (pct < 20 ? " low" : "") }, el("i", { style: "width:" + pct + "%" })));
    } else {
      timeBox = el("div", { class: "stat" }, el("b", { text: b.status === "waiting_friend" ? windowLabel(b.window_minutes).replace(" (test)", "") : "Closed" }),
        el("span", { text: b.status === "waiting_friend" ? "Starts when accepted" : "Deadline " + (b.deadline ? new Date(b.deadline).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—") }));
    }
    card.appendChild(el("div", { class: "stats" },
      el("div", { class: "stat" }, el("b", { text: String(b.status === "waiting_friend" ? b.stake : potOf(b)) }),
        el("span", { text: b.status === "waiting_friend" ? "Held so far" : b.rollover_in ? "Pot · incl. " + b.rollover_in + " rollover" : "Pot (credits)" })),
      b.code_word ? el("div", { class: "stat code" }, el("b", { text: b.code_word }), el("span", { text: "Code word · write it on paper in the photo" }))
        : el("div", { class: "stat" }, el("b", { text: "By sight" }), el("span", { text: "No code word · the AI looks for the item below" })),
      timeBox));
    if (b.must_show) card.appendChild(el("div", { class: "must" }, ic("eye"), el("span", null, el("small", { text: "Photo must show" }), el("b", { text: b.must_show })), el("em", { text: "AI checks by sight" })));

    if (b.status === "waiting_friend") {
      var row = el("div", { class: "actions" });
      if (me() === b.player_b) {
        row.appendChild(on(el("button", { type: "button" }, ic("check"), "Accept & stake " + b.stake), "click", function (e) { act({ action: "accept", bet_id: b.id }, e.currentTarget); }));
        row.appendChild(el("span", { class: "muted small", text: "The clock starts when you accept." }));
      } else if (me() === b.player_a) {
        row.appendChild(el("span", { class: "waiting" }, el("span", { class: "spinner" }), "Waiting for " + name(b.player_b) + " to accept"));
        row.appendChild(on(el("button", { type: "button", class: "ghost small", text: "Cancel & refund" }), "click", function (e) { act({ action: "cancel", bet_id: b.id }, e.currentTarget); }));
      }
      card.appendChild(row);
      return card;
    }

    var sides = el("div", { class: "sides" });
    [b.player_a, b.player_b].forEach(function (pid) { sides.appendChild(side(b, pid, proofs.filter(function (p) { return p.player_id === pid; }))); });
    card.appendChild(sides);

    if (b.status === "live" && inBet) {
      var bothDone = [b.player_a, b.player_b].every(function (pid) { return proofs.some(function (p) { return p.player_id === pid && (p.status === "passed" || p.status === "counted"); }); });
      var timeUp = Date.parse(b.deadline) <= Date.now();
      var row2 = el("div", { class: "actions" });
      row2.appendChild(on(el("button", { type: "button", class: bothDone || timeUp ? "" : "ghost" }, ic("flag"), "Check results"), "click", function (e) { act({ action: "check_results", bet_id: b.id }, e.currentTarget); }));
      if (b.window_minutes === 2 && !timeUp) row2.appendChild(on(el("button", { type: "button", class: "ghost small", text: "End now (test)" }), "click", function (e) { act({ action: "end_now", bet_id: b.id }, e.currentTarget); }));
      row2.appendChild(el("span", { class: "muted small", text: bothDone ? "You both proved it, so results are ready." : timeUp ? "Time's up, so results are ready." : "Results open when you both prove it or time runs out." }));
      card.appendChild(row2);
    }
    if (b.status === "results") card.appendChild(resultsPanel(b));
    if (b.status === "settled") card.appendChild(settledPanel(b));
    if (b.status === "called_off") card.appendChild(el("div", { class: "panel" }, el("p", { class: "why",
      text: "Called off" + (b.approved_by ? " by " + name(b.approved_by) : "") + ": " + b.reject_reason + ". Stakes were refunded and nothing was posted." })));
    if (history) card.appendChild(on(el("button", { type: "button", class: "ghost small expand", text: compact ? "Show photos & progress" : "Hide details" }), "click", function () {
      state.open[b.id] = !state.open[b.id]; renderBets();
    }));
    return card;
  }

  function side(b, pid, proofs) {
    var done = proofs.some(function (p) { return p.status === "passed" || p.status === "counted"; });
    var held = proofs.find(function (p) { return p.status === "held"; });
    var s = el("div", { class: "side" + (done ? " won" : "") },
      el("div", { class: "side-head" }, el("span", { class: "who" }, avatar(pid), name(pid) + (pid === me() ? " (you)" : "")),
        done ? pill("passed") : held ? pill("held") : el("span", { class: "status-text", text: proofs.length ? proofs.length + " tried · not proven yet" : "No photo yet" })));
    proofs.forEach(function (p) { s.appendChild(proofRow(b, pid, p)); });
    if (b.status === "live" && me() === pid && !done && !held && Date.parse(b.deadline) > Date.now()) s.appendChild(uploader(b));
    else if (b.status === "live" && !done && !held && pid !== me()) s.appendChild(el("p", { class: "hint-line" }, ic("clock"), "Waiting for " + name(pid) + "'s photo"));
    return s;
  }

  function proofRow(b, pid, p) {
    var memo = el("details", { class: "memo" }, el("summary", { text: "What the AI looked at" }));
    var ul = el("ul"); (p.agent_notes || []).concat(["Model: " + p.ai_model]).forEach(function (n) { ul.appendChild(el("li", { text: n })); }); memo.appendChild(ul);
    var reasons = el("ul", { class: "reasons" }); (p.reasons || []).forEach(function (r) { reasons.appendChild(el("li", { text: r })); });
    var thumb = p.photo_url ? on(el("button", { type: "button", class: "thumb", "aria-label": "Open photo " + p.attempt }, el("img", { src: p.photo_url, alt: "Proof photo " + p.attempt + " from " + name(pid), loading: "lazy" })),
      "click", function () { openPhoto(p.photo_url, name(pid) + " · photo " + p.attempt + " · " + (LABELS[p.status] || p.status)); }) : null;
    var body = el("div", { class: "proof-body" }, el("div", { class: "row between" }, el("span", { class: "muted small", text: "Photo " + p.attempt + " · " + ago(p.created_at) }), pill(p.status)), reasons, memo);
    if (p.status === "held" && b.status === "live" && me() !== pid && (me() === b.player_a || me() === b.player_b)) {
      body.appendChild(el("p", { class: "hint-line" }, ic("alert"), "The AI wasn't sure. You decide:"));
      body.appendChild(el("div", { class: "actions" },
        on(el("button", { type: "button", class: "small" }, ic("check"), "Count it"), "click", function (e) { act({ action: "review_proof", bet_id: b.id, proof_id: p.id, decision: "count" }, e.currentTarget); }),
        on(el("button", { type: "button", class: "ghost small" }, ic("x"), "Don't count"), "click", function (e) { act({ action: "review_proof", bet_id: b.id, proof_id: p.id, decision: "dont" }, e.currentTarget); })));
    } else if (p.status === "held" && me() === pid) body.appendChild(el("p", { class: "hint-line" }, ic("clock"), "Waiting for " + name(other(pid)) + " to review it"));
    return el("div", { class: "proof" + (thumb ? "" : " no-photo") }, thumb, body);
  }

  function uploader(b) {
    var box = el("div", { class: "upload" }), pend = state.pending[b.id];
    if (!pend) {
      var file = el("input", { type: "file", accept: "image/*", "aria-label": "Take or choose a proof photo" });
      var drop = el("label", { class: "drop" }, ic("camera"), el("b", { text: "Take or choose your proof photo" }),
        el("span", { class: "muted", text: "Show the goal done + " + (b.code_word ? b.code_word + " on paper" : b.must_show) + (b.code_word && b.must_show ? " + " + b.must_show : "") }), file);
      on(file, "change", function () { if (file.files[0]) pick(b, file.files[0]); });
      ["dragenter", "dragover"].forEach(function (t) { on(drop, t, function (e) { e.preventDefault(); drop.classList.add("drag"); }); });
      ["dragleave", "drop"].forEach(function (t) { on(drop, t, function () { drop.classList.remove("drag"); }); });
      on(drop, "drop", function (e) { e.preventDefault(); var f = e.dataTransfer.files[0]; if (f) pick(b, f); });
      box.appendChild(drop);
      return box;
    }
    var prev = el("div", { class: "preview" + (pend.judging ? " judging" : "") }, el("img", { src: pend.url, alt: "Your photo, not sent yet" }));
    if (pend.judging) prev.appendChild(el("span", { class: "judging-label" }, el("span", { class: "spinner" }), "AI is judging your photo…"));
    else prev.appendChild(on(el("button", { type: "button", class: "small swap", text: "Change" }), "click", function () { URL.revokeObjectURL(pend.url); delete state.pending[b.id]; renderBets(); }));
    var note = el("input", { type: "text", maxlength: "200", placeholder: "Add a note (optional)", "aria-label": "Note" }); note.value = pend.note || "";
    on(note, "input", function () { pend.note = note.value; });
    var send = on(el("button", { type: "button" }, ic("send"), pend.judging ? "Judging…" : "Send proof"), "click", function () { sendProof(b, send); });
    if (pend.judging) { send.disabled = true; note.disabled = true; }
    box.appendChild(prev); box.appendChild(note); box.appendChild(send);
    return box;
  }
  function pick(b, f) {
    if (!/^image\//.test(f.type)) { toast("That isn't a photo.", "error"); return; }
    state.pending[b.id] = { file: f, url: URL.createObjectURL(f), note: "" }; renderBets();
  }
  async function sendProof(b) {
    var pend = state.pending[b.id]; if (!pend || pend.judging) return;
    pend.judging = true; state.busy = true; renderBets();
    try {
      var img = await shrink(pend.file);
      var r = await call("prove", { bet_id: b.id, player: me(), image: img.data, media_type: img.type, note: pend.note || "" });
      URL.revokeObjectURL(pend.url); delete state.pending[b.id];
      if (r.status === "passed") { toast("Passed. " + r.message, "good"); }
      else toast(r.message, r.status === "held" ? "" : "error");
    } catch (e) { pend.judging = false; toast(e.message, "error"); }
    state.busy = false; await load();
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
      img.onerror = function () { reject(new Error("That file isn't a photo the browser can read (try a JPEG or PNG).")); };
      img.src = url;
    });
  }

  function payoutRows(b) {
    var p = b.proposal || {}, box = el("div", { class: "payouts" });
    if (p.outcome === "both_missed") {
      box.appendChild(el("div", { class: "payout" }, el("span", { class: "who" }, ic("refresh"), el("b", { text: "Rollover pot" }), " · next bet"), el("span", { class: "amt roll", text: "+" + p.total })));
    } else (p.payouts || []).forEach(function (x) {
      box.appendChild(el("div", { class: "payout" }, el("span", { class: "who" }, avatar(x.player), el("b", { text: name(x.player) }),
        p.outcome === "one_won" ? " · wins the pot" : " · stake back"), el("span", { class: "amt up", text: "+" + x.credits })));
    });
    return box;
  }
  function headline(p) {
    return p.outcome === "both_done" ? "You both proved it" : p.outcome === "one_won" ? name(p.payouts[0].player) + " wins" : "Nobody proved it";
  }

  function resultsPanel(b) {
    var p = b.proposal || {}, approvers = p.approver || [], can = approvers.indexOf(me()) >= 0;
    var panel = el("div", { class: "panel results" },
      el("div", { class: "panel-title" }, el("b", { text: headline(p) }), el("span", { class: "muted small", text: "Drafted by code" })),
      payoutRows(b),
      el("p", { class: "why", text: "Nothing moves until " + approvers.map(name).join(" or ") + " approves" + (p.outcome === "one_won" ? ", since they'd lose credits." : ".") }));
    if (!can) {
      panel.appendChild(el("p", { class: "waiting" }, el("span", { class: "spinner" }), "Waiting for " + approvers.map(name).join(" or ") + " to approve"));
      panel.appendChild(el("div", { class: "post" }, el("div", { class: "post-head" }, ic("message"), "Will post to Discord"), b.result_text));
      return panel;
    }
    var text = el("textarea", { rows: "6", "aria-label": "Results message to post" }); text.value = b.result_text;
    var reason = el("input", { type: "text", placeholder: "Reason (needed to reject)", "aria-label": "Reason for rejecting" });
    panel.appendChild(el("label", { class: "post-head" }, ic("message"), "Message for your Discord (you can edit it)"));
    panel.appendChild(text);
    panel.appendChild(el("div", { class: "actions" },
      on(el("button", { type: "button" }, ic("check"), "Approve & settle"), "click", function (e) { act({ action: "approve", bet_id: b.id, text: text.value }, e.currentTarget); }),
      reason,
      on(el("button", { type: "button", class: "ghost" }, ic("x"), "Reject"), "click", function (e) { act({ action: "reject", bet_id: b.id, reason: reason.value }, e.currentTarget); })));
    reason.style.flex = "1"; reason.style.minWidth = "180px";
    return panel;
  }
  function settledPanel(b) {
    var p = b.proposal || {};
    return el("div", { class: "panel done" },
      el("div", { class: "panel-title" }, el("b", { text: headline(p) }), el("span", { class: "muted small", text: "Approved by " + name(b.approved_by) + (b.settled_at ? " · " + ago(b.settled_at) : "") })),
      payoutRows(b),
      el("div", { class: "post" }, el("div", { class: "post-head" }, ic("message"),
        b.discord_message_id ? "Posted to Discord" : b.post_error ? "Not posted: " + b.post_error : "Discord"), b.result_text));
  }

  function openPhoto(src, cap) {
    var d = $("lightbox"); $("lightboxImg").src = src; $("lightboxImg").alt = cap; $("lightboxCap").textContent = cap;
    if (d.showModal) d.showModal(); else window.open(src, "_blank", "noopener");
  }

  function tick() {
    document.querySelectorAll(".clock[data-deadline]").forEach(function (c) {
      var d = c.getAttribute("data-deadline"), total = Number(c.getAttribute("data-total"));
      c.textContent = left(d);
      var bar = c.parentNode.querySelector(".bar"); if (!bar) return;
      var pct = Math.max(0, Math.round(((Date.parse(d) - Date.now()) / total) * 100));
      bar.firstChild.style.width = pct + "%"; bar.classList.toggle("low", pct < 20);
    });
  }

  // ---------- Wire up ----------
  document.querySelectorAll("[data-icon]").forEach(function (n) { if (!n.firstChild) n.appendChild(icon(n.getAttribute("data-icon"))); });
  on($("newBet"), "submit", function (e) {
    e.preventDefault();
    var goal = $("goal").value.trim();
    if (goal.length < 3) { toast("Write a goal (at least 3 characters).", "error"); $("goal").focus(); return; }
    var useCode = state.proof === "code", must = $("mustShow").value.trim();
    if (!useCode && must.length < 2) { toast("Say what the photo must show, or switch to a code word.", "error"); $("mustShow").focus(); return; }
    act({ action: "create", friend: $("friend").value, goal: goal, stake: Number($("stake").value), window_minutes: state.windowMin, proof: state.proof,
      code_word: useCode ? $("code").value.trim() : "", must_show: useCode ? "" : must }, $("createBtn"))
      .then(function (r) {
        $("createBtn").disabled = false;
        if (r) { $("goal").value = ""; $("code").value = ""; $("mustShow").value = ""; state.tab = "active"; renderBets(); summary(); $("bets").scrollIntoView({ behavior: "smooth" }); }
      });
  });
  on($("logForm"), "submit", async function (e) {
    e.preventDefault();
    var goal = $("lgGoal").value.trim(), stake = Math.floor(Number($("lgStake").value));
    if (goal.length < 3) { toast("Write the goal (at least 3 characters).", "error"); $("lgGoal").focus(); return; }
    if (!(stake >= 0 && stake <= 1000)) { toast("Stake must be 0 to 1000.", "error"); return; }
    if (!$("lgDate").value) { toast("Pick the date of the bet.", "error"); return; }
    var oc = $("lgOutcome").value.split(":"), mine = me(), them = other(mine);
    var row = { source: "manual", bet_date: $("lgDate").value, player_a: mine, player_b: them, goal: goal, stake: stake, pot: stake * 2,
      outcome: oc[0], winner: oc[1] || null, note: $("lgNote").value.trim() };
    var btn = $("lgBtn"); btn.disabled = true;
    var res = await sb.from("pi_log").insert(row);
    btn.disabled = false;
    if (res.error) { toast("Couldn't save it: " + res.error.message, "error"); return; }
    $("lgGoal").value = ""; $("lgNote").value = "";
    toast("Added to the bet log.", "good"); state.logFilter = "all"; await load();
  });
  on($("tabActive"), "click", function () { state.tab = "active"; renderBets(); tick(); });
  on($("tabDone"), "click", function () { state.tab = "done"; renderBets(); });
  on($("refresh"), "click", function () { load().then(function () { toast("Up to date."); }); });
  on($("reset"), "click", function () {
    var typed = window.prompt("Type RESET to delete every bet and give both players 100 credits again.");
    if (typed === "RESET") act({ action: "reset", confirm: "RESET" });
  });
  on($("lightbox"), "click", function (e) { if (e.target === $("lightbox")) $("lightbox").close(); });
  document.documentElement.classList.add("js");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { threshold: 0.08 });
    document.querySelectorAll(".reveal").forEach(function (n) { io.observe(n); });
  } else document.querySelectorAll(".reveal").forEach(function (n) { n.classList.add("in"); });
  setInterval(tick, 1000);
  setInterval(function () {
    var a = document.activeElement;
    if (!document.hidden && !state.busy && !(a && a.matches("input, textarea, select"))) load();
  }, 8000);
  load();
})();
