/* CFM Case Management demo. All data is fictional. */
"use strict";

const LOCAL_KEY = "cfm-demo-v1";
const S = {d: null, user: null, ui: {}, charts: [], local: {cases: [], patches: {}}};
const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const COL = {accent: "#4F46E5", rail: "#1E1B4B", crit: "#B42318", high: "#C4500F", med: "#A16207", low: "#5B6478", closed: "#15803D", rev: "#7C3AED", prog: "#2563EB", line: "#E3E5EE"};
const TEAM_COL = {GFA: "#4F46E5", NUT: "#0EA5A4", SR: "#C4500F", ENG: "#A16207", REG: "#2563EB", PA: "#B42318"};

/* ---------------------------------------------------------------- time (minutes since 1 Jan 2022) */
const T0 = Date.UTC(2022, 0, 1);
let NOW;
const dt = m => new Date(T0 + m * 60000);
const fmtD = m => m == null ? "" : dt(m).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"});
const fmtT = m => m == null ? "" : `${fmtD(m)}, ${dt(m).toISOString().slice(11, 16)}`;
const isoD = m => dt(m).toISOString().slice(0, 10);
const monthOf = m => dt(m).toISOString().slice(0, 7);
const monthLabel = k => new Date(k + "-01T00:00:00Z").toLocaleDateString("en-GB", {month: "short", timeZone: "UTC"});
const dur = mins => mins == null ? "" : mins < 60 ? `${Math.round(mins)} min` : mins < 2880 ? `${(mins / 60).toFixed(1)} h` : `${(mins / 1440).toFixed(1)} days`;
const toMin = (dateStr) => Math.round((Date.parse(dateStr + "T00:00:00Z") - T0) / 60000);

/* ---------------------------------------------------------------- model */
function build(d) {
  S.d = d;
  NOW = d.meta.as_of_min;
  d.U = d.users.map((u, i) => ({i, email: u[0], name: u[1], role: u[2], org: u[3], team: u[4], area: u[5], desk: u[6], mgr: u[7]}));
  d.P = d.people.map((p, i) => ({i, id: p[0], first: p[1], last: p[2], gender: p[3], dob: p[4], nat: p[5], fam: p[6], camp: p[7]}));
  d.pById = new Map(d.P.map(p => [p.id, p]));
  d.L = d.labels;
  d.D = d.desks;
  d.qrBy = new Map(d.qr.map(q => [q.qr_code, q]));
  d.teamName = Object.fromEntries(d.teams.map(t => [t.team_id, t.name]));
  d.orgName = Object.fromEntries(d.orgs.map(o => [o.org_id, o.name]));
  d.C = d.cases.map(r => mk(r));
  d.byNo = new Map(d.C.map(c => [c.no, c]));
  d.byPerson = new Map();
  d.C.forEach(c => { if (c.p >= 0) { if (!d.byPerson.has(c.p)) d.byPerson.set(c.p, []); d.byPerson.get(c.p).push(c); } });
  d.issueBy = new Map(d.issues.map(r => [r[0], r]));
  loadLocal();
}
function mk(r) {
  const t = r[6], abs = v => v == null ? null : t + v;
  return {no: r[0], p: r[1], lab: r[2], desk: r[3], cm: r[4], hd: r[5], t, first: abs(r[7]), review: abs(r[8]), close1: abs(r[9]), close: abs(r[10]),
    reopen: abs(r[11]), loop: abs(r[12]), loopRes: r[13], calls: r[14], out: r[15], st: r[16], sens: !!r[17], typed: !!r[18], flag: !!r[19], valid: !!r[20], res: r[21], loop1: abs(r[22]), ev: []};
}
const L = c => S.d.L[c.lab];
const deadline = c => c.t + L(c).days * 1440;
const stage = c => c.st !== 3 ? S.d.statuses[c.st] : (c.loop != null ? "Loop closed" : "Awaiting call-back");
const escalated = c => c.close1 == null ? deadline(c) < NOW : c.close1 > deadline(c);
const metDeadline = c => c.close1 != null && c.close1 <= deadline(c);
const openNow = c => stage(c) !== "Loop closed";
const overdue = c => c.close == null && deadline(c) < NOW;
const sensitive = c => c.sens || L(c).sensitive;
const resolutionText = c => c.resText || (c.res >= 0 ? S.d.resolutions[L(c).id][c.res] : "");
const person = c => c.p >= 0 ? S.d.P[c.p] : null;
const pname = p => p ? `${p.first} ${p.last}` : "Unknown person";

/* local changes, kept in this browser */
function loadLocal() {
  try { S.local = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null") || {cases: [], patches: {}}; } catch (e) { S.local = {cases: [], patches: {}}; }
  for (const lc of S.local.cases) { const c = {...lc, ev: lc.ev || []}; S.d.C.push(c); S.d.byNo.set(c.no, c); if (c.p >= 0) { if (!S.d.byPerson.has(c.p)) S.d.byPerson.set(c.p, []); S.d.byPerson.get(c.p).push(c); } }
  for (const [no, patch] of Object.entries(S.local.patches)) { const c = S.d.byNo.get(+no); if (c) Object.assign(c, patch); }
  // actions made in this browser are stamped on the last day of the data, after the desks close at 17:00
  const stamps = [toMin("2022-12-31") + 17 * 60, ...S.local.cases.map(c => c.t), ...Object.values(S.local.patches).flatMap(p => (p.ev || []).map(e => e.m))];
  S.clock = Math.max(...stamps);
}
function saveLocal() { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(S.local)); } catch (e) { /* storage may be blocked */ } }
function tick() { S.clock = Math.min(S.clock + 3, NOW); return S.clock; }
function patch(c, fields, event) {
  Object.assign(c, fields);
  if (event) { c.ev = [...(c.ev || []), event]; }
  if (c.localCase) { const i = S.local.cases.findIndex(x => x.no === c.no); S.local.cases[i] = {...c}; }
  else S.local.patches[c.no] = {...(S.local.patches[c.no] || {}), ...fields, ev: c.ev};
  saveLocal();
}

/* who can see what */
function canSee(c, u = S.user) {
  if (u.role === "admin") return true;
  if (u.role === "team_lead") return sensitive(c) ? u.team === "PA" : (L(c).team === u.team || S.d.U[c.cm].team === u.team);
  if (u.role === "case_manager") return c.cm === u.i;
  if (u.role === "helpdesk") return S.d.D[c.desk].desk_id === u.desk;
  return false;
}
const masked = c => sensitive(c) && S.user.role === "helpdesk";
const PAGES = {
  admin: ["dashboard", "inbox", "board", "escalations", "reports", "labels", "quality"],
  team_lead: ["dashboard", "inbox", "board", "escalations", "reports"],
  case_manager: ["phone"],
  helpdesk: ["newcase", "callbacks", "desk", "labels"],
};
const PAGE = {dashboard: "Dashboard", inbox: "Inbox", board: "Board", escalations: "Escalations", reports: "Reports", labels: "QR labels", quality: "Data quality",
  phone: "Case manager app", newcase: "New case", callbacks: "Call-backs", desk: "Desk cases"};
const ICON = {
  dashboard: '<path d="M4 13h6V4H4zm0 7h6v-5H4zm10 0h6v-9h-6zm0-16v5h6V4z"/>',
  inbox: '<path d="M4 4h16v12h-5l-1.5 3h-3L9 16H4z" fill="none" stroke="currentColor" stroke-width="2"/>',
  board: '<path d="M4 4h4v16H4zm6 0h4v10h-4zm6 0h4v13h-4z"/>',
  escalations: '<path d="M12 3l9 16H3zM11 10v4h2v-4zm0 6v2h2v-2z"/>',
  reports: '<path d="M6 3h9l4 4v14H6zm2 8h8v2H8zm0 4h8v2H8z"/>',
  labels: '<path d="M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm11 1h2v2h-2zm3 3h2v2h-2zm-4 0h2v2h-2zm4-4h2v2h-2z"/>',
  quality: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6zm-1 12.6l5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4z"/>',
  phone: '<path d="M7 2h10a2 2 0 012 2v16a2 2 0 01-2 2H7a2 2 0 01-2-2V4a2 2 0 012-2zm0 3v13h10V5zm4 14v1h2v-1z"/>',
  newcase: '<path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z"/>',
  callbacks: '<path d="M6.6 10.8a15 15 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.6 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1 11.4 11.4 0 00.6 3.6 1 1 0 01-.25 1z"/>',
  desk: '<path d="M3 6h18v3H3zm2 5h14v9H5zm4 2v2h6v-2z"/>',
};

/* ---------------------------------------------------------------- helpers */
function destroyCharts() { S.charts.forEach(c => c.destroy()); S.charts = []; }
function chart(el, cfg) {
  if (typeof Chart === "undefined") { el.innerHTML = '<p class="muted">Charts need an internet connection (Chart.js).</p>'; return; }
  Chart.defaults.font.family = '"IBM Plex Sans", system-ui, sans-serif'; Chart.defaults.color = "#6B7085";
  const cv = document.createElement("canvas"); el.innerHTML = ""; el.appendChild(cv);
  S.charts.push(new Chart(cv, cfg));
}
function qrSvg(text, cell = 3) {
  if (typeof qrcode === "undefined") return '<div class="muted" style="font-size:11px">QR</div>';
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({cellSize: cell, margin: 2, scalable: true});
}
const sevChip = s => `<span class="chip sev-${s}">${s}</span>`;
const stChip = st => `<span class="chip st st-${st.replace(/ /g, "-")}">${st}</span>`;
const sensChip = c => sensitive(c) ? '<span class="chip sens">Sensitive</span>' : "";
const overChip = c => overdue(c) ? `<span class="chip over">${Math.floor((NOW - deadline(c)) / 1440)}d overdue</span>` : "";
function table(head, rows, click) {
  return `<div class="tablewrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${
    rows.map((r, i) => `<tr class="${click ? "click" : ""}" data-i="${i}">${r.cells.map(x => `<td>${x}</td>`).join("")}</tr>`).join("") ||
    `<tr><td colspan="${head.length}" class="muted">Nothing to show.</td></tr>`}</tbody></table></div>`;
}
function bind(el, rows, fn) { $$("tr.click", el).forEach(tr => tr.onclick = () => fn(rows[+tr.dataset.i])); }
function csv(name, head, rows) {
  const q = v => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([[head, ...rows].map(r => r.map(q).join(",")).join("\n")], {type: "text/csv"}));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const visible = () => S.d.C.filter(c => canSee(c) && c.valid !== false);
function periodBar(onChange) {
  const opts = [["all", "All of 2022"], ["q1", "Jan to Mar"], ["q2", "Apr to Jun"], ["q3", "Jul to Sep"], ["q4", "Oct to Dec"], ...Array.from({length: 12}, (_, i) => [`m${i}`, new Date(Date.UTC(2022, i, 1)).toLocaleDateString("en-GB", {month: "long", timeZone: "UTC"})])];
  const teams = S.user.role === "admin" ? `<select id="pt"><option value="all">All teams</option>${S.d.teams.map(t => `<option value="${t.team_id}" ${S.ui.team === t.team_id ? "selected" : ""}>${t.name}</option>`).join("")}</select>` : "";
  setTimeout(() => {
    $("#pp").onchange = e => { S.ui.period = e.target.value; onChange(); };
    if ($("#pt")) $("#pt").onchange = e => { S.ui.team = e.target.value; onChange(); };
  });
  return `<div class="filters"><select id="pp">${opts.map(([v, l]) => `<option value="${v}" ${(S.ui.period || "all") === v ? "selected" : ""}>${l}</option>`).join("")}</select>${teams}</div>`;
}
function inPeriod(c) {
  const p = S.ui.period || "all";
  if (S.user.role === "admin" && S.ui.team && S.ui.team !== "all" && L(c).team !== S.ui.team) return false;
  if (p === "all") return true;
  const mo = dt(c.t).getUTCMonth();
  if (p[0] === "q") return Math.floor(mo / 3) === +p[1] - 1;
  return mo === +p.slice(1);
}

/* ---------------------------------------------------------------- sign in and shell */
function signIn() {
  destroyCharts();
  S.user = null;
  const U = S.d.U;
  const pick = (role, f = () => true) => U.filter(u => u.role === role && f(u));
  const groups = [
    ["Information management", pick("admin")],
    ["WFP team leads (case managers' managers)", pick("team_lead", u => ["GFA", "REG", "PA"].includes(u.team))],
    ["Case managers (phone app)", pick("case_manager", u => (u.team === "GFA" && u.area === "Kutupalong") || (u.team === "REG" && u.area === "Teknaf") || (u.team === "PA" && u.area === "Balukhali"))],
    ["Helpdesk staff (camp feedback desks)", pick("helpdesk", u => ["HD02", "HD09"].includes(u.desk) && u.email.includes(".1@"))],
  ];
  const desc = u => u.role === "admin" ? "Sees everything" : u.role === "team_lead" ? `${S.d.teamName[u.team]} lead` :
    u.role === "case_manager" ? `${S.d.teamName[u.team]}, ${u.area} · ${S.d.orgName[u.org]}` : `${S.d.D.find(d => d.desk_id === u.desk).name} · ${S.d.orgName[u.org]}`;
  $("#app").innerHTML = `<div class="signin"><div class="sbox">
    <div class="sside"><div style="width:44px;height:44px;border-radius:12px;background:#4F46E5;display:grid;place-items:center">${logo()}</div>
      <h1>CFM Case Management</h1>
      <p class="muted" style="margin:0 0 12px">Complaints and feedback from camp helpdesks, routed to the right case manager and closed with the person who raised it.</p>
      <ol><li>The helpdesk scans the person's card and a complaint-label QR code.</li><li>The case manager gets it on their phone and records the resolution.</li>
        <li>Past the deadline, it escalates to their manager.</li><li>The helpdesk calls the person back and closes the loop. They can reopen within 7 days.</li></ol>
      <p class="muted" style="font-size:12.5px">All people, organisations and numbers are fictional.</p></div>
    <div class="smain"><h2 style="font-size:18px">Sign in with a demo account</h2>
      <form id="sf" class="filters" style="margin-top:10px"><input id="se" type="email" placeholder="name@organisation.example" style="flex:1" autocomplete="off"><button class="btn primary">Sign in</button></form>
      <div id="serr" class="err hidden" style="margin-top:8px"></div>
      ${groups.map(([g, list]) => `<div class="grp">${g}</div>` + list.map(u => `<button class="acct" data-e="${esc(u.email)}"><span><b>${esc(u.name)}</b><small>${esc(u.email)}</small></span><span class="muted" style="font-size:12px;text-align:right">${esc(desc(u))}</span></button>`).join("")).join("")}
    </div></div></div>`;
  const go = email => {
    const u = U.find(x => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!u) { const e = $("#serr"); e.textContent = "That email is not one of the demo accounts."; e.classList.remove("hidden"); return; }
    S.user = u; S.ui = {};
    try { sessionStorage.setItem("cfm-user", u.email); } catch (e) {}
    nav(PAGES[u.role][0]);
  };
  $("#sf").onsubmit = e => { e.preventDefault(); go($("#se").value); };
  $$(".acct").forEach(b => b.onclick = () => go(b.dataset.e));
}
function logo() { return '<svg width="24" height="24" viewBox="0 0 24 24" fill="#fff"><path d="M4 4h16v11H9l-5 4z" opacity=".95"/><path d="M8 8h8v1.6H8zm0 3h5v1.6H8z" fill="#4F46E5"/></svg>'; }
function nav(page, arg) {
  destroyCharts();
  S.page = page;
  const u = S.user, pages = PAGES[u.role];
  const initials = u.name.split(" ").map(w => w[0]).join("").slice(0, 2);
  const scope = u.role === "admin" ? "Information management · all teams" : u.role === "team_lead" ? `${S.d.teamName[u.team]} team lead` :
    u.role === "case_manager" ? `${S.d.teamName[u.team]} case manager, ${u.area}` : `${S.d.D.find(d => d.desk_id === u.desk).name}`;
  $("#app").innerHTML = `<div class="shell"><aside class="rail"><div class="logo">${logo()}</div>
      ${pages.map(p => `<button data-p="${p}" class="${p === page ? "on" : ""}"><svg viewBox="0 0 24 24" fill="currentColor">${ICON[p]}</svg>${PAGE[p]}</button>`).join("")}
      <div class="spacer"></div></aside>
    <div class="content"><div class="topbar"><h1>${PAGE[page]}</h1><span class="muted" style="font-size:12.5px">As of ${fmtD(NOW)}</span>
      <div class="who"><span style="text-align:right"><b>${esc(u.name)}</b><br><span class="muted">${esc(scope)}</span></span><div class="avatar">${initials}</div><button class="btn small" id="out">Sign out</button></div></div>
      <main id="main"></main>
      <p class="muted" style="font-size:12px;padding:0 22px 20px">Portfolio demo with fictional data (2022). Not affiliated with WFP, UNHCR, UNICEF or SugarCRM. <a href="https://github.com/IHKashif/cfm-case-management">Code on GitHub</a></p></div></div>`;
  $$(".rail button[data-p]").forEach(b => b.onclick = () => nav(b.dataset.p));
  $("#out").onclick = () => { try { sessionStorage.removeItem("cfm-user"); } catch (e) {} signIn(); };
  ({dashboard, inbox, board, escalations, reports, labels, quality, phone, newcase, callbacks, desk})[page](arg);
  window.scrollTo(0, 0);
}

/* ---------------------------------------------------------------- case detail (shared) */
function caseDetail(c, opts = {}) {
  const lab = L(c), p = person(c), d = S.d, cm = d.U[c.cm], mgr = cm.mgr != null ? d.U[cm.mgr] : null, hd = d.U[c.hd], desk = d.D[c.desk];
  const qr = d.qrBy.get(`CFM-${lab.id}-${desk.desk_id}`);
  if (masked(c)) {
    return `<div class="detail"><span class="mono muted">Case ${c.no}</span><h2>Sensitive case</h2><div>${sensChip(c)} ${stChip(stage(c))}</div>
      <div class="masked" style="margin-top:16px">Details are visible only to the assigned case manager, their manager and information management.<br>Logged ${fmtT(c.t)} at ${esc(desk.name)}.</div></div>`;
  }
  const ev = [], localMs = new Set((c.ev || []).map(e => e.m));
  const push = e => { if (!localMs.has(e.m)) ev.push(e); };
  ev.push({m: c.t, cls: "", t: `Logged at ${esc(desk.name)}`, s: `by ${esc(hd.name)} · ${c.typed ? "ID typed by hand" : "card and label scanned"}`});
  if (c.first) push({m: c.first, cls: "", t: "Case manager picked it up (In progress)", s: `${esc(cm.name)}, ${dur(c.first - c.t)} after logging`});
  if (c.review) push({m: c.review, cls: "rev", t: "Put in review", s: "Needed further attention"});
  if (escalated(c) && deadline(c) <= NOW) push({m: deadline(c), cls: "esc", t: `Escalated to ${mgr ? esc(mgr.name) : "the team lead"}`, s: `Not closed within ${lab.days} day${lab.days > 1 ? "s" : ""}`});
  if (c.close1) push({m: c.close1, cls: "done", t: "Closed by the case manager", s: `${dur(c.close1 - c.t)} after logging${c.reopen ? "" : ` · ${esc(d.outcomes[c.out] ?? "")}`}`});
  if (c.reopen) {
    if (c.loop1 != null && c.loop1 < c.reopen) push({m: c.loop1, cls: "call", t: "Call-back: person informed, loop closed", s: "First answer"});
    push({m: c.reopen, cls: "esc", t: "Reopened by the helpdesk", s: "The person was not satisfied with the answer"});
    if (c.close && c.close !== c.close1) push({m: c.close, cls: "done", t: "Closed again by the case manager", s: esc(d.outcomes[c.out] ?? "")});
  }
  (c.ev || []).forEach(e => ev.push({m: e.m, cls: e.cls || "", t: esc(e.t), s: esc(e.s || "") + ' <span class="chip st" style="color:#4F46E5">this browser</span>'}));
  if (c.loop) push({m: c.loop, cls: c.loopRes === 1 ? "esc" : "call", t: c.loopRes === 1 ? "Loop closed: could not reach the person" : "Call-back: person informed, loop closed",
    s: `${c.calls} call${c.calls === 1 ? "" : "s"} · ${dur(c.loop - (c.close || c.t))} after the case was closed`});
  ev.sort((a, b) => a.m - b.m);
  const prev = (d.byPerson.get(c.p) || []).filter(x => x.no !== c.no && canSee(x)).sort((a, b) => b.t - a.t).slice(0, 6);
  const issue = d.issueBy.get(c.no);
  return `<div class="detail">
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><span class="mono muted">Case ${c.no}</span><span>${overChip(c)}</span></div>
    <h2>${esc(lab.label)}</h2>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${stChip(stage(c))} ${sevChip(lab.severity)} ${sensChip(c)} <span class="chip" style="background:#EEF0FF;color:#4F46E5">${esc(d.teamName[lab.team])}</span></div>
    ${issue ? `<div class="warn" style="margin-top:12px"><b>Data quality:</b> ${esc(issue[3])}</div>` : ""}
    <div class="cards">
      <div class="card"><div class="h">Beneficiary card (QR 1)</div>${p ? `<div class="kv">
        <span>Name</span><b>${esc(pname(p))}</b><span>Individual ID</span><span class="mono">${p.id}</span><span>Family case ID</span><span class="mono">${p.fam}</span>
        <span>Gender</span><span>${p.gender === "F" ? "Female" : "Male"}</span><span>Date of birth</span><span>${p.dob}</span><span>Nationality</span><span>${esc(p.nat)}</span></div>` :
        `<p class="muted" style="margin:0">ID <span class="mono">${esc(issue ? issue[1] : "")}</span> is not in the registry.</p>`}</div>
      <div class="card"><div class="h">Complaint label (QR 2)</div><div class="kv">
        <span>Label</span><span class="mono">${qr ? qr.qr_code : ""}</span><span>Desk</span><span>${esc(desk.name)}</span>
        <span>Case manager</span><span>${esc(cm.name)}<br><span class="mono muted">${esc(cm.email)}</span></span>
        <span>Deadline</span><span>${lab.days} day${lab.days > 1 ? "s" : ""} · ${fmtT(deadline(c))}</span><span>Escalates to</span><span>${mgr ? esc(mgr.name) : ""}</span></div></div>
    </div>
    ${resolutionText(c) || c.st === 3 ? `<div class="card" style="margin-bottom:12px"><div class="h">Resolution</div>${resolutionText(c) ? esc(resolutionText(c)) : '<span class="muted">No resolution recorded</span>'}${c.out != null ? `<div class="muted" style="margin-top:4px">${esc(d.outcomes[c.out])}</div>` : ""}</div>` : ""}
    ${opts.actions || ""}
    <h3 style="font-size:14px;margin-top:6px">Timeline</h3>
    <ul class="timeline">${ev.map(e => `<li class="${e.cls}"><i></i><b>${e.t}</b><small>${fmtT(e.m)} · ${e.s}</small></li>`).join("")}
      ${openNow(c) ? `<li><i style="border-color:#C7C9F5"></i><b class="muted">${stage(c) === "Awaiting call-back" ? "Waiting for the helpdesk call-back" : "Waiting for the case manager"}</b></li>` : ""}</ul>
    ${prev.length ? `<h3 style="font-size:14px;margin-top:10px">Other cases from this person</h3>${table(["Case", "Logged", "Complaint", "Stage"], prev.map(x => ({x, cells: [`<span class="mono">${x.no}</span>`, fmtD(x.t), esc(L(x).label), stChip(stage(x))]})), true)}` : ""}
  </div>`;
}
function bindPrev(el, c, open) {
  const prev = (S.d.byPerson.get(c.p) || []).filter(x => x.no !== c.no && canSee(x)).sort((a, b) => b.t - a.t).slice(0, 6);
  $$("tr.click", el).forEach(tr => tr.onclick = () => open(prev[+tr.dataset.i]));
}

/* ---------------------------------------------------------------- inbox (leads, admin) */
function inbox(openNo) {
  const ui = S.ui.inbox = S.ui.inbox || {stage: "open", label: "all", desk: "all", q: "", shown: 120, sel: null};
  if (openNo) { ui.sel = openNo; ui.stage = "all"; }
  const all = visible();
  const stages = [["open", "All open"], ["Pending", "Pending"], ["In progress", "In progress"], ["In review", "In review"], ["Awaiting call-back", "Awaiting call-back"], ["overdue", "Overdue"], ["Loop closed", "Loop closed"], ["all", "Everything"]];
  const count = k => all.filter(c => k === "all" || (k === "open" ? openNow(c) : k === "overdue" ? overdue(c) : stage(c) === k)).length;
  const labs = [...new Set(all.map(c => c.lab))].sort((a, b) => a - b);
  $("#main").innerHTML = `<div class="inbox">
    <div class="col fcol">
      ${stages.map(([k, l]) => `<button class="stagebtn ${ui.stage === k ? "on" : ""}" data-s="${k}"><span>${l}</span><span class="muted">${count(k).toLocaleString("en")}</span></button>`).join("")}
      <label>Search</label><input type="search" id="iq" placeholder="Case no., person ID or name" value="${esc(ui.q)}">
      <label>Complaint</label><select id="il"><option value="all">All complaints</option>${labs.map(i => `<option value="${i}" ${String(ui.label) === String(i) ? "selected" : ""}>${esc(S.d.L[i].label)}</option>`).join("")}</select>
      <label>Desk</label><select id="id"><option value="all">All desks</option>${S.d.D.map((d, i) => `<option value="${i}" ${String(ui.desk) === String(i) ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select>
    </div>
    <div class="col lcol" id="list"></div>
    <div class="col" id="det"><div class="detail muted">Select a case.</div></div></div>`;
  const filt = () => {
    const q = ui.q.trim().toLowerCase();
    return all.filter(c => (ui.stage === "all" || (ui.stage === "open" ? openNow(c) : ui.stage === "overdue" ? overdue(c) : stage(c) === ui.stage)) &&
      (ui.label === "all" || c.lab === +ui.label) && (ui.desk === "all" || c.desk === +ui.desk) &&
      (!q || String(c.no).includes(q) || (person(c) && (person(c).id.toLowerCase().includes(q) || pname(person(c)).toLowerCase().includes(q)))))
      .sort((a, b) => b.t - a.t);
  };
  const renderList = () => {
    const rows = filt();
    $("#list").innerHTML = rows.slice(0, ui.shown).map(c => `<div class="item ${ui.sel === c.no ? "on" : ""}" data-no="${c.no}">
        <div class="top"><span class="t">${masked(c) ? "Sensitive case" : esc(L(c).label)}</span><span class="muted mono">${c.no}</span></div>
        <div class="muted" style="font-size:12.5px">${masked(c) ? "" : esc(pname(person(c))) + " · "}${esc(S.d.D[c.desk].name.replace(" feedback desk", ""))} · ${fmtD(c.t)}</div>
        <div style="display:flex;gap:5px;flex-wrap:wrap">${stChip(stage(c))} ${sevChip(L(c).severity)} ${sensChip(c)} ${overChip(c)}</div></div>`).join("") +
      (rows.length > ui.shown ? `<div style="padding:12px;text-align:center"><button class="btn small" id="more">Show more (${(rows.length - ui.shown).toLocaleString("en")} left)</button></div>` : "") +
      (rows.length ? "" : '<p class="muted" style="padding:14px">No cases match.</p>');
    $$(".item", $("#list")).forEach(el => el.onclick = () => { ui.sel = +el.dataset.no; renderList(); showDet(); });
    if ($("#more")) $("#more").onclick = () => { ui.shown += 200; renderList(); };
  };
  const showDet = () => {
    const c = S.d.byNo.get(ui.sel);
    if (!c) return;
    $("#det").innerHTML = caseDetail(c);
    bindPrev($("#det"), c, x => { ui.sel = x.no; renderList(); showDet(); });
  };
  $$(".stagebtn").forEach(b => b.onclick = () => { ui.stage = b.dataset.s; ui.shown = 120; inbox(); });
  $("#iq").oninput = e => { ui.q = e.target.value; ui.shown = 120; renderList(); };
  $("#il").onchange = e => { ui.label = e.target.value; renderList(); };
  $("#id").onchange = e => { ui.desk = e.target.value; renderList(); };
  renderList();
  if (ui.sel) showDet();
}

/* ---------------------------------------------------------------- board */
function board() {
  const all = visible();
  const lanes = ["Pending", "In progress", "In review", "Awaiting call-back", "Loop closed"];
  const week = NOW - 7 * 1440;
  const by = lanes.map(l => all.filter(c => stage(c) === l && (l !== "Loop closed" || c.loop >= week)).sort((a, b) => a.t - b.t));
  $("#main").innerHTML = `<p class="muted" style="margin:0 0 12px">Open cases on ${fmtD(NOW)}, oldest first, plus cases whose loop closed in the last 7 days (they can still be reopened).</p>
    <div class="board">${lanes.map((l, i) => `<div class="lane"><h3>${stChip(l)}<span class="muted">${by[i].length}</span></h3>${by[i].slice(0, 60).map(c => `<div class="bcard" data-no="${c.no}">
      <div style="display:flex;justify-content:space-between"><b style="font-size:13px">${masked(c) ? "Sensitive case" : esc(L(c).label)}</b></div>
      <div class="muted" style="font-size:12px">#${c.no} · ${esc(S.d.U[c.cm].name)} · ${fmtD(c.t)}</div>
      <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap">${sevChip(L(c).severity)} ${overChip(c)} ${l === "Loop closed" ? `<span class="chip" style="background:#E8F5EC;color:#15803D">reopen until ${fmtD(c.loop + 7 * 1440)}</span>` : ""}</div></div>`).join("")}
      ${by[i].length > 60 ? `<p class="muted" style="font-size:12px">+${by[i].length - 60} more in the Inbox</p>` : ""}</div>`).join("")}</div>`;
  $$(".bcard").forEach(b => b.onclick = () => nav("inbox", +b.dataset.no));
}

/* ---------------------------------------------------------------- dashboard */
function dashboard() {
  $("#main").innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
      <p class="muted" style="margin:0">${S.user.role === "admin" ? "All teams and desks" : `${S.d.teamName[S.user.team]} team${S.user.team === "PA" ? ", including sensitive cases" : ""}`}</p>${periodBar(dashboard)}</div>
    <div class="kpis" id="k"></div>
    <div class="grid g2">
      <div class="panel"><h3>Cases logged each month</h3><p class="sub">By responsible WFP team</p><div class="chart" id="c1"></div></div>
      <div class="panel"><h3>Closed within the deadline</h3><p class="sub">Share of cases the case manager closed before the label's escalation deadline</p><div class="chart" id="c2"></div></div>
      <div class="panel"><h3>Complaints</h3><p class="sub">Cases by label, and share closed on time</p><div class="chart tall" id="c3" style="height:380px"></div></div>
      <div class="panel"><h3>Time to close</h3><p class="sub">Days from logging to the case manager closing the case</p><div class="chart" id="c4"></div>
        <div id="loopbox" style="margin-top:10px"></div></div>
      <div class="panel"><h3>Case managers</h3><p class="sub">Workload and timeliness in the period</p><div id="cmt"></div></div>
      <div class="panel"><h3>Helpdesks</h3><p class="sub">Cases logged, ID scan rate and call-back results</p><div id="hdt"></div></div>
    </div>`;
  const all = visible().filter(inPeriod);
  const closed = all.filter(c => c.close1 != null);
  const met = all.filter(metDeadline).length;
  const days = closed.map(c => (c.close1 - c.t) / 1440).sort((a, b) => a - b);
  const loops = all.filter(c => c.loop != null);
  const k = [["Cases logged", all.length.toLocaleString("en"), ""], ["Closed on time", all.length ? Math.round(met / all.length * 100) + "%" : "n/a", "kg"],
    ["Median days to close", days.length ? days[Math.floor(days.length / 2)].toFixed(1) : "n/a", ""], ["Escalated", all.filter(escalated).length.toLocaleString("en"), "kw"],
    ["Loop closed", all.length ? Math.round(loops.length / all.length * 100) + "%" : "n/a", ""], ["Reopened", all.length ? (all.filter(c => c.reopen).length / all.length * 100).toFixed(1) + "%" : "n/a", ""],
    ["Open on 31 Dec", all.filter(openNow).length.toLocaleString("en"), "kb"]];
  $("#k").innerHTML = k.map(([l, n, c]) => `<div class="kpi ${c}"><div class="n">${n}</div><div class="l">${l}</div></div>`).join("");
  const months = [...new Set(all.map(c => monthOf(c.t)))].sort();
  const teams = [...new Set(all.map(c => L(c).team))];
  chart($("#c1"), {type: "bar", data: {labels: months.map(monthLabel), datasets: teams.map(t => ({label: S.d.teamName[t], data: months.map(m => all.filter(c => L(c).team === t && monthOf(c.t) === m).length), backgroundColor: TEAM_COL[t], borderRadius: 2}))},
    options: {maintainAspectRatio: false, scales: {x: {stacked: true, grid: {display: false}}, y: {stacked: true, grid: {color: COL.line}}}, plugins: {legend: {position: "bottom", labels: {boxWidth: 12}}}}});
  const pct = (arr) => arr.length ? +(arr.filter(metDeadline).length / arr.length * 100).toFixed(1) : null;
  chart($("#c2"), {type: "line", data: {labels: months.map(monthLabel), datasets: [{label: "On time %", data: months.map(m => pct(all.filter(c => monthOf(c.t) === m))), borderColor: COL.accent, backgroundColor: COL.accent, tension: .3, pointRadius: 3}]},
    options: {maintainAspectRatio: false, scales: {y: {min: 50, max: 100, ticks: {callback: v => v + "%"}, grid: {color: COL.line}}, x: {grid: {display: false}}}, plugins: {legend: {display: false},
      annotation: {}}}});
  const labs = [...new Set(all.map(c => c.lab))].sort((a, b) => all.filter(c => c.lab === b).length - all.filter(c => c.lab === a).length);
  chart($("#c3"), {type: "bar", data: {labels: labs.map(i => S.d.L[i].label), datasets: [
      {label: "Cases", data: labs.map(i => all.filter(c => c.lab === i).length), backgroundColor: labs.map(i => TEAM_COL[S.d.L[i].team]), xAxisID: "x", borderRadius: 3},
      {label: "On time %", data: labs.map(i => pct(all.filter(c => c.lab === i))), type: "line", showLine: false, pointRadius: 5, pointStyle: "rectRot", borderColor: COL.rail, backgroundColor: "#fff", xAxisID: "x2"}]},
    options: {indexAxis: "y", maintainAspectRatio: false, scales: {x: {grid: {color: COL.line}, title: {display: true, text: "cases"}}, x2: {position: "top", min: 0, max: 100, grid: {display: false}, ticks: {callback: v => v + "%"}}, y: {grid: {display: false}, ticks: {font: {size: 11}}}},
      plugins: {legend: {position: "bottom", labels: {boxWidth: 12}}}}});
  const bins = [[0, 1, "< 1"], [1, 2, "1-2"], [2, 3, "2-3"], [3, 5, "3-5"], [5, 7, "5-7"], [7, 10, "7-10"], [10, 1e9, "10+"]];
  chart($("#c4"), {type: "bar", data: {labels: bins.map(b => b[2]), datasets: [{data: bins.map(([a, b]) => days.filter(x => x >= a && x < b).length), backgroundColor: COL.accent, borderRadius: 3}]},
    options: {maintainAspectRatio: false, plugins: {legend: {display: false}}, scales: {x: {title: {display: true, text: "days"}, grid: {display: false}}, y: {grid: {color: COL.line}}}}});
  const unreach = loops.filter(c => c.loopRes === 1).length;
  const cb = loops.filter(c => c.close != null).map(c => (c.loop - c.close) / 1440).sort((a, b) => a - b);
  $("#loopbox").innerHTML = `<div class="note">Call-backs: median <b>${cb.length ? cb[Math.floor(cb.length / 2)].toFixed(1) : "n/a"} days</b> from case closed to loop closed. <b>${unreach.toLocaleString("en")}</b> people could not be reached after ${S.d.rules.callback_attempts} calls.</div>`;
  const cms = [...new Set(all.map(c => c.cm))].map(i => { const cs = all.filter(c => c.cm === i); const u = S.d.U[i];
    return {u, n: cs.length, on: pct(cs), open: cs.filter(openNow).length, rev: cs.filter(c => c.review).length}; }).sort((a, b) => b.n - a.n);
  $("#cmt").innerHTML = table(["Case manager", "Team, area", "Cases", "On time", "In review", "Open"], cms.slice(0, 14).map(r => ({cells: [esc(r.u.name), `${r.u.team}, ${esc(r.u.area || "")}`, r.n.toLocaleString("en"),
    `<b style="color:${r.on >= 85 ? COL.closed : r.on >= 75 ? COL.med : COL.crit}">${r.on}%</b>`, r.rev, r.open]})));
  const desks = S.d.D.map((d, i) => { const cs = all.filter(c => c.desk === i); return {d, n: cs.length, scan: cs.length ? Math.round(cs.filter(c => !c.typed).length / cs.length * 100) : 0,
    unr: cs.filter(c => c.loopRes === 1).length, ro: cs.filter(c => c.reopen).length}; }).filter(r => r.n);
  $("#hdt").innerHTML = table(["Desk", "Run by", "Cases", "Scanned", "Not reached", "Reopened"], desks.map(r => ({cells: [esc(r.d.name.replace(" feedback desk", "")), esc(S.d.orgName[r.d.org_id]), r.n.toLocaleString("en"), r.scan + "%", r.unr, r.ro]})));
}

/* ---------------------------------------------------------------- escalations */
function escalations(tab = "open") {
  const all = visible();
  const open = all.filter(overdue).sort((a, b) => deadline(a) - deadline(b));
  const past = all.filter(c => escalated(c) && c.close1 != null && c.t >= NOW - 30 * 1440).sort((a, b) => b.t - a.t);
  const list = tab === "open" ? open : past;
  $("#main").innerHTML = `<div class="filters" style="margin-bottom:12px"><button class="btn ${tab === "open" ? "primary" : ""}" data-t="open">Overdue now (${open.length})</button>
      <button class="btn ${tab === "past" ? "primary" : ""}" data-t="past">Escalated in the last 30 days (${past.length})</button>
      <span class="muted" style="margin-left:auto">A case escalates to the case manager's manager when it is not closed within the deadline printed on its label.</span></div>
    <div class="panel"><div id="et"></div></div>`;
  $$("button[data-t]").forEach(b => b.onclick = () => escalations(b.dataset.t));
  const rows = list.map(c => { const cm = S.d.U[c.cm]; const mgr = cm.mgr != null ? S.d.U[cm.mgr] : null; return {c, cells: [`<span class="mono">${c.no}</span>`,
    masked(c) ? "Sensitive case" : esc(L(c).label), sevChip(L(c).severity), esc(cm.name), mgr ? esc(mgr.name) : "", fmtD(c.t), fmtD(deadline(c)),
    tab === "open" ? `<b style="color:${COL.crit}">${((NOW - deadline(c)) / 1440).toFixed(1)} days</b>` : `${((c.close1 - deadline(c)) / 1440).toFixed(1)} days late`, stChip(stage(c))]}; });
  $("#et").innerHTML = table(["Case", "Complaint", "Severity", "Case manager", "Escalated to", "Logged", "Deadline", tab === "open" ? "Overdue by" : "Closed", "Stage"], rows, true);
  bind($("#et"), rows, r => nav("inbox", r.c.no));
}

/* ---------------------------------------------------------------- reports */
function reports(type) {
  type = type || S.ui.report || "monthly"; S.ui.report = type;
  const types = [["monthly", "Monthly report by complaint"], ["cases", "Case list"], ["open", "Open cases on 31 Dec"], ["escalations", "Escalations"], ["workload", "Case manager workload"],
    ["callbacks", "Call-back results"], ["repeat", "Repeat complainants (3+ in 30 days)"]];
  $("#main").innerHTML = `<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px"><div class="filters"><select id="rt">${types.map(([v, l]) => `<option value="${v}" ${v === type ? "selected" : ""}>${l}</option>`).join("")}</select>${periodBar(() => reports(type))}</div>
    <button class="btn primary" id="dl">Download CSV</button></div><div class="panel"><p class="muted" id="rc" style="margin:0 0 8px"></p><div id="rp"></div></div>`;
  $("#rt").onchange = e => reports(e.target.value);
  const all = visible().filter(inPeriod), d = S.d;
  let head = [], rows = [];
  const lab = c => masked(c) ? "Sensitive case" : L(c).label;
  if (type === "monthly") {
    const g = new Map();
    all.forEach(c => { const key = monthOf(c.t) + "|" + c.lab; if (!g.has(key)) g.set(key, []); g.get(key).push(c); });
    head = ["month", "team", "complaint", "logged", "closed_on_time_pct", "escalated", "reopened", "loop_closed", "median_days_to_close"];
    rows = [...g.entries()].sort().map(([key, cs]) => { const [m, li] = key.split("|"); const l = d.L[+li]; const ds = cs.filter(c => c.close1 != null).map(c => (c.close1 - c.t) / 1440).sort((a, b) => a - b);
      return [m, l.team, l.label, cs.length, Math.round(cs.filter(metDeadline).length / cs.length * 100), cs.filter(escalated).length, cs.filter(c => c.reopen).length, cs.filter(c => c.loop).length, ds.length ? ds[Math.floor(ds.length / 2)].toFixed(2) : ""]; });
  } else if (type === "cases" || type === "open" || type === "escalations") {
    const list = type === "cases" ? all : type === "open" ? all.filter(openNow) : all.filter(escalated);
    head = ["case", "logged", "complaint", "severity", "team", "desk", "case_manager", "stage", "deadline", "closed_by_case_manager", "loop_closed", "outcome"];
    rows = list.sort((a, b) => a.t - b.t).map(c => [c.no, fmtT(c.t), lab(c), L(c).severity, L(c).team, d.D[c.desk].desk_id, d.U[c.cm].name, stage(c), fmtT(deadline(c)), fmtT(c.close1), fmtT(c.loop), d.outcomes[c.out] ?? ""]);
  } else if (type === "workload") {
    head = ["case_manager", "email", "team", "area", "organisation", "cases", "closed_on_time_pct", "median_hours_to_pick_up", "in_review", "open_now"];
    const ids = [...new Set(all.map(c => c.cm))];
    rows = ids.map(i => { const u = d.U[i], cs = all.filter(c => c.cm === i), h = cs.filter(c => c.first).map(c => (c.first - c.t) / 60).sort((a, b) => a - b);
      return [u.name, u.email, u.team, u.area, d.orgName[u.org], cs.length, Math.round(cs.filter(metDeadline).length / cs.length * 100), h.length ? h[Math.floor(h.length / 2)].toFixed(1) : "", cs.filter(c => c.review).length, cs.filter(openNow).length]; })
      .sort((a, b) => (a[2] + a[3]).localeCompare(b[2] + b[3]));
  } else if (type === "callbacks") {
    head = ["desk", "loops_closed", "informed", "could_not_reach", "median_days_case_closed_to_loop_closed", "reopened"];
    rows = d.D.map((ds, i) => { const cs = all.filter(c => c.desk === i && c.loop); const x = cs.filter(c => c.close).map(c => (c.loop - c.close) / 1440).sort((a, b) => a - b);
      return [ds.name, cs.length, cs.filter(c => c.loopRes === 0).length, cs.filter(c => c.loopRes === 1).length, x.length ? x[Math.floor(x.length / 2)].toFixed(2) : "", all.filter(c => c.desk === i && c.reopen).length]; });
  } else {
    head = ["person_id", "name", "cases_in_period", "first", "last", "complaints"];
    const by = new Map(); all.forEach(c => { if (c.p < 0) return; if (!by.has(c.p)) by.set(c.p, []); by.get(c.p).push(c); });
    for (const [p, cs] of by) {
      if (cs.length < 3) continue; cs.sort((a, b) => a.t - b.t);
      if (cs.some((c, i) => i + 2 < cs.length && cs[i + 2].t - c.t <= 30 * 1440)) {
        const pp = d.P[p]; rows.push([pp.id, pname(pp), cs.length, fmtD(cs[0].t), fmtD(cs[cs.length - 1].t), [...new Set(cs.map(lab))].join("; ")]);
      }
    }
    rows.sort((a, b) => b[2] - a[2]);
  }
  $("#rc").textContent = `${rows.length.toLocaleString("en")} rows${rows.length > 100 ? ", first 100 shown" : ""}`;
  $("#rp").innerHTML = table(head, rows.slice(0, 100).map(r => ({cells: r.map(x => esc(x ?? ""))})));
  $("#dl").onclick = () => csv(`cfm_${type}_${S.ui.period || "2022"}.csv`, head, rows);
}

/* ---------------------------------------------------------------- QR labels */
function labels() {
  const d = S.d, u = S.user;
  const deskIds = u.role === "helpdesk" ? [u.desk] : d.D.map(x => x.desk_id);
  S.ui.qdesk = S.ui.qdesk && deskIds.includes(S.ui.qdesk) ? S.ui.qdesk : deskIds[0];
  const sheet = d.qr.filter(q => q.helpdesk_id === S.ui.qdesk);
  $("#main").innerHTML = `<div class="grid g2" style="grid-template-columns:1fr 1.3fr;align-items:start">
    <div class="panel"><h3>Complaint labels and routing</h3><p class="sub">Each label decides the team, severity, sensitivity and escalation deadline</p>
      ${table(["Label", "Team", "Severity", "Deadline", ""], d.L.map(l => ({cells: [esc(l.label), l.team, sevChip(l.severity), `${l.days} day${l.days > 1 ? "s" : ""}`, l.sensitive ? '<span class="chip sens">Sensitive</span>' : ""]})))}</div>
    <div class="panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 style="margin:0">Printed QR sheet</h3>
      ${deskIds.length > 1 ? `<select id="qd">${deskIds.map(x => `<option ${x === S.ui.qdesk ? "selected" : ""}>${x}</option>`).join("")}</select>` : `<span class="mono">${esc(S.ui.qdesk)}</span>`}</div>
      <p class="sub" style="margin:6px 0 12px">One code per complaint at ${esc(d.D.find(x => x.desk_id === S.ui.qdesk).name)}. Each code carries the routing below. Click a code to see what it contains.</p>
      <div class="qrgrid">${sheet.map((q, i) => `<div class="qrtile" data-i="${i}">${qrSvg(payload(q))}<b>${esc(q.label)}</b><div class="mono muted">${q.qr_code}</div></div>`).join("")}</div>
      <pre id="qp" class="mono" style="background:#F7F8FB;border:1px solid #E3E5EE;border-radius:10px;padding:12px;white-space:pre-wrap;margin-top:12px">Click a code.</pre></div></div>`;
  if ($("#qd")) $("#qd").onchange = e => { S.ui.qdesk = e.target.value; labels(); };
  $$(".qrtile").forEach(t => t.onclick = () => { $$(".qrtile").forEach(x => x.classList.remove("on")); t.classList.add("on"); $("#qp").textContent = JSON.stringify(JSON.parse(payload(sheet[+t.dataset.i])), null, 2); });
}
function payload(q) {
  return JSON.stringify({label: q.label, id: q.qr_code, camp: q.camp, helpdesk: q.helpdesk, severity: q.severity, sensitive: q.sensitive, case_manager: q.case_manager,
    case_manager_email: q.case_manager_email, escalation_days: q.escalation_days, escalation_to: q.escalation_to, wfp_team: q.wfp_team});
}
function cardPayload(p) { return JSON.stringify({name: p.first, surname: p.last, gender: p.gender, date_of_birth: p.dob, nationality: p.nat, individual_id: p.id, family_case_id: p.fam}); }

/* ---------------------------------------------------------------- data quality */
function quality(kind = "all") {
  const d = S.d;
  const type = f => f.startsWith("Closed with no") ? "No resolution" : f.startsWith("Beneficiary ID") ? "Unknown beneficiary" : f.startsWith("Duplicate") ? "Duplicate case" :
    f.startsWith("Sensitive") ? "Sensitive flag missing" : f.startsWith("Loop closed") ? "Loop closed too early" : f.startsWith("Assigned") ? "Misrouted" : f.startsWith("Reopened") ? "Late reopen" : "Other";
  const kinds = ["No resolution", "Unknown beneficiary", "Duplicate case", "Sensitive flag missing", "Loop closed too early", "Misrouted", "Late reopen"];
  const why = {"No resolution": "Closed by the case manager without saying what was done, so the helpdesk has nothing to tell the person.",
    "Unknown beneficiary": "An ID typed by hand when the scanner failed, with a wrong digit. The person cannot be found or called back.",
    "Duplicate case": "The same person, same complaint, same day, logged twice. The later case is excluded from the numbers.",
    "Sensitive flag missing": "A misconduct, fraud or protection complaint without the sensitive flag, so more people can see it than should.",
    "Loop closed too early": "The helpdesk closed the loop before the case manager had closed the case.",
    "Misrouted": "Assigned to a case manager outside the team the label routes to.",
    "Late reopen": `Reopened after the ${d.rules.reopen_window_days}-day window.`};
  const list = d.issues.filter(r => kind === "all" || r[3].split("; ").some(f => type(f) === kind));
  $("#main").innerHTML = `<p class="muted" style="margin:0 0 12px">Checks the pipeline runs on the SugarCRM export before the numbers reach the dashboards.</p>
    <div class="kpis">${kinds.map(k => `<div class="kpi kw" style="cursor:pointer" data-k="${k}"><div class="n">${d.issues.filter(r => r[3].split("; ").some(f => type(f) === k)).length}</div><div class="l">${k}</div></div>`).join("")}</div>
    ${kind !== "all" ? `<div class="note" style="margin-bottom:12px"><b>${kind}.</b> ${why[kind]} <a href="#" id="clr">Show all</a></div>` : ""}
    <div class="panel"><div id="qt"></div></div>`;
  $$(".kpi[data-k]").forEach(b => b.onclick = () => quality(b.dataset.k));
  if ($("#clr")) $("#clr").onclick = e => { e.preventDefault(); quality(); };
  const rows = list.map(r => ({no: r[0], cells: [`<span class="mono">${r[0]}</span>`, fmtT(r[2]), `<span class="mono">${esc(r[1])}</span>`, esc(r[3]), r[4] ? "Kept" : "Excluded"]}));
  $("#qt").innerHTML = table(["Case", "Logged", "Beneficiary ID", "Issue", "In the numbers"], rows, true);
  bind($("#qt"), rows, r => nav("inbox", r.no));
}

/* ---------------------------------------------------------------- helpdesk */
function myDesk() { return S.d.D.findIndex(d => d.desk_id === S.user.desk); }
function newcase() {
  const d = S.d, di = myDesk(), desk = d.D[di];
  const pool = d.P.filter(p => p.camp === desk.camp);
  const sheet = d.qr.filter(q => q.helpdesk_id === desk.desk_id);
  const st = S.ui.nc = S.ui.nc || {p: null, q: null, typed: false, note: ""};
  $("#main").innerHTML = `<div class="scan">
    <div class="panel"><div class="step">1 · Scan the beneficiary card</div>
      <div class="filters"><button class="btn primary" id="scanp">Scan card</button><span class="muted">or type the ID</span><input type="text" id="pid" placeholder="IND-0001234" style="width:150px"><button class="btn" id="findp">Find</button></div>
      <div id="perr"></div><div id="pcard" style="margin-top:12px"></div></div>
    <div class="panel"><div class="step">2 · Scan the complaint label</div><p class="sub" style="margin:0 0 10px">The printed sheet at ${esc(desk.name)}. Click a code to scan it.</p>
      <div class="qrgrid">${sheet.map((q, i) => `<div class="qrtile ${st.q === q.qr_code ? "on" : ""}" data-i="${i}">${qrSvg(payload(q), 2)}<b>${esc(q.label)}</b><div>${sevChip(q.severity)}</div></div>`).join("")}</div></div>
  </div><div class="panel" style="margin-top:14px" id="submitbox"></div>`;
  const drawP = () => {
    const p = st.p ? d.P[st.p] : null;
    if (!p) { $("#pcard").innerHTML = '<p class="muted">No card scanned yet.</p>'; return; }
    const prev = (d.byPerson.get(p.i) || []).sort((a, b) => b.t - a.t);
    const recent = prev.filter(c => c.t > NOW - 30 * 1440);
    $("#pcard").innerHTML = `<div class="idcard"><div class="qr">${qrSvg(cardPayload(p), 2)}</div><div class="kv"><span>Name</span><b>${esc(pname(p))}</b><span>Individual ID</span><span class="mono">${p.id}</span>
      <span>Family case</span><span class="mono">${p.fam}</span><span>Gender, born</span><span>${p.gender === "F" ? "Female" : "Male"}, ${p.dob}</span><span>Nationality</span><span>${esc(p.nat)}</span></div></div>
      ${recent.length >= 2 ? `<div class="warn" style="margin-top:10px">${recent.length} cases from this person in the last 30 days. Check whether this is the same issue.</div>` : ""}
      ${prev.length ? `<p class="muted" style="margin:10px 0 4px">Earlier cases</p>${table(["Case", "Logged", "Complaint", "Stage"], prev.slice(0, 4).map(c => ({cells: [`<span class="mono">${c.no}</span>`, fmtD(c.t), masked(c) ? "Sensitive case" : esc(L(c).label), stChip(stage(c))]})))}` : ""}`;
  };
  const drawSubmit = () => {
    const q = st.q ? d.qrBy.get(st.q) : null, p = st.p != null ? d.P[st.p] : null;
    const li = q ? d.L.findIndex(l => l.id === q.label_id) : -1;
    const dup = p && q && (d.byPerson.get(p.i) || []).some(c => c.lab === li && isoD(c.t) === isoD(S.clock));
    $("#submitbox").innerHTML = `<div class="step">3 · Check and log</div>
      ${q ? `<div class="kv" style="grid-template-columns:150px 1fr;margin-bottom:10px"><span>Complaint</span><b>${esc(q.label)}</b><span>Routed to</span><span>${esc(q.case_manager)} (${esc(q.wfp_team)})</span>
        <span>Severity</span><span>${sevChip(q.severity)} ${q.sensitive ? '<span class="chip sens">Sensitive</span>' : ""}</span><span>Deadline</span><span>${q.escalation_days} day${q.escalation_days > 1 ? "s" : ""}, then to ${esc(q.escalation_to)}</span></div>` : '<p class="muted">Scan a complaint label.</p>'}
      <textarea id="note" placeholder="Short note in the person's words (optional)">${esc(st.note)}</textarea>
      ${dup ? '<div class="err" style="margin-top:8px">This person already has a case with this complaint today. Check the earlier case instead of logging a duplicate.</div>' : ""}
      <div style="margin-top:10px;display:flex;gap:8px"><button class="btn primary" id="logit" ${p && q && !dup ? "" : "disabled"}>Log case</button><button class="btn ghost" id="clear">Clear</button></div><div id="logged"></div>`;
    $("#note").oninput = e => { st.note = e.target.value; };
    $("#clear").onclick = () => { S.ui.nc = null; newcase(); };
    $("#logit").onclick = () => {
      const lab = d.L[li], cmEmail = q.case_manager_email, cm = d.U.find(u => u.email === cmEmail);
      const no = Math.max(...d.C.map(c => c.no)) + 1, t = tick();
      const c = {no, p: p.i, lab: li, desk: di, cm: cm.i, hd: S.user.i, t, first: null, review: null, close1: null, close: null, reopen: null, loop: null, loopRes: null, calls: 0,
        out: null, st: 0, sens: lab.sensitive, typed: st.typed, flag: false, valid: true, res: -1, ev: [], localCase: true, note: st.note};
      d.C.push(c); d.byNo.set(no, c); if (!d.byPerson.has(p.i)) d.byPerson.set(p.i, []); d.byPerson.get(p.i).push(c);
      S.local.cases.push({...c}); saveLocal();
      S.ui.nc = null;
      newcase();
      $("#logged").innerHTML = `<div class="ok" style="margin-top:10px">Case <b>${no}</b> logged as Pending. ${esc(cm.name)} has been notified on the phone app. Sign in as <span class="mono">${esc(cm.email)}</span> to respond.</div>`;
      $("#submitbox").scrollIntoView({behavior: "smooth"});
    };
  };
  $("#scanp").onclick = () => { st.p = pool[Math.floor(Math.random() * pool.length)].i; st.typed = false; drawP(); drawSubmit(); };
  $("#findp").onclick = () => {
    const m = $("#pid").value.match(/\d+/), id = m ? `IND-${String(+m[0]).padStart(7, "0")}` : "";
    const p = d.pById.get(id);
    $("#perr").innerHTML = p ? "" : `<div class="err" style="margin-top:8px">${esc(id || $("#pid").value)} is not in the registry. Check the digits or scan the card.</div>`;
    if (p) { st.p = p.i; st.typed = true; drawP(); drawSubmit(); }
  };
  $$(".qrtile").forEach(t => t.onclick = () => { st.q = sheet[+t.dataset.i].qr_code; $$(".qrtile").forEach(x => x.classList.toggle("on", x === t)); drawSubmit(); });
  drawP(); drawSubmit();
}
function callbacks() {
  const d = S.d, di = myDesk();
  const list = d.C.filter(c => c.desk === di && stage(c) === "Awaiting call-back").sort((a, b) => a.close - b.close);
  $("#main").innerHTML = `<p class="muted" style="margin:0 0 12px">Cases the case manager has closed. Call the person, tell them the decision, then close the loop. After ${d.rules.callback_attempts} unanswered calls the loop closes as "could not reach".</p>
    <div class="grid" style="grid-template-columns:420px 1fr;align-items:start"><div class="panel" style="padding:0;overflow:hidden"><div id="cl"></div></div><div class="panel" id="cd"><p class="muted">Select a case to call back.</p></div></div>`;
  $("#cl").innerHTML = list.map(c => `<div class="item" data-no="${c.no}"><div class="top"><span class="t">${masked(c) ? "Sensitive case" : esc(L(c).label)}</span><span class="mono muted">${c.no}</span></div>
      <div class="muted" style="font-size:12.5px">${masked(c) ? "" : esc(pname(person(c))) + " · "}closed ${fmtD(c.close)} · ${c.calls} call${c.calls === 1 ? "" : "s"} so far</div></div>`).join("") || '<p class="muted" style="padding:14px">No call-backs waiting.</p>';
  $$(".item", $("#cl")).forEach(el => el.onclick = () => {
    $$(".item", $("#cl")).forEach(x => x.classList.toggle("on", x === el));
    const c = d.byNo.get(+el.dataset.no);
    const actions = `<div class="card" style="margin-bottom:12px;background:#FFF8F1;border-color:#F5D0B5"><div class="h">Call-back</div>
      <p style="margin:0 0 8px">Tell the person: <b>${esc(resolutionText(c) || "No resolution recorded. Ask the case manager before calling.")}</b></p>
      <div class="filters"><button class="btn primary" id="reach" ${resolutionText(c) ? "" : "disabled"}>Reached, informed</button><button class="btn" id="noans">No answer</button></div></div>`;
    $("#cd").innerHTML = caseDetail(c, {actions});
    $("#reach").onclick = () => { const m = tick(); patch(c, {loop: m, loopRes: 0, calls: c.calls + 1}, {m, t: "Call-back: person informed, loop closed", cls: "call", s: `by ${S.user.name}`}); callbacks(); };
    $("#noans").onclick = () => {
      const m = tick(), n = c.calls + 1;
      if (n >= d.rules.callback_attempts) patch(c, {loop: m, loopRes: 1, calls: n}, {m, t: "Loop closed: could not reach the person", cls: "esc", s: `after ${n} calls`});
      else patch(c, {calls: n}, {m, t: `Call-back ${n}: no answer`, cls: "call", s: `by ${S.user.name}`});
      callbacks();
    };
  });
}
function desk() {
  const d = S.d, di = myDesk();
  const list = d.C.filter(c => c.desk === di).sort((a, b) => b.t - a.t).slice(0, 300);
  const canReopen = c => c.loop != null && NOW - 7 * 1440 <= c.loop && c.loopRes === 0;
  $("#main").innerHTML = `<p class="muted" style="margin:0 0 12px">The latest 300 cases logged at ${esc(d.D[di].name)}. A case can be reopened within ${d.rules.reopen_window_days} days of the loop closing if the person was not satisfied.</p>
    <div class="grid" style="grid-template-columns:440px 1fr;align-items:start"><div class="panel" style="padding:0;overflow:auto;max-height:calc(100vh - 170px)"><div id="dl"></div></div><div class="panel" id="dd"><p class="muted">Select a case.</p></div></div>`;
  $("#dl").innerHTML = list.map(c => `<div class="item" data-no="${c.no}"><div class="top"><span class="t">${masked(c) ? "Sensitive case" : esc(L(c).label)}</span><span class="mono muted">${c.no}</span></div>
    <div class="muted" style="font-size:12.5px">${masked(c) ? "" : esc(pname(person(c))) + " · "}${fmtD(c.t)}</div><div style="display:flex;gap:5px;flex-wrap:wrap">${stChip(stage(c))} ${canReopen(c) ? '<span class="chip" style="background:#E8F5EC;color:#15803D">can reopen</span>' : ""}</div></div>`).join("");
  $$(".item", $("#dl")).forEach(el => el.onclick = () => {
    $$(".item", $("#dl")).forEach(x => x.classList.toggle("on", x === el));
    const c = d.byNo.get(+el.dataset.no);
    const actions = canReopen(c) ? `<div class="card" style="margin-bottom:12px"><div class="h">Reopen</div><p style="margin:0 0 8px" class="muted">Loop closed ${fmtD(c.loop)}. Reopen until ${fmtD(c.loop + 7 * 1440)}.</p><button class="btn primary" id="reop">Reopen case</button></div>` :
      (c.loop != null && !masked(c) ? `<p class="muted" style="font-size:12.5px">The ${d.rules.reopen_window_days}-day reopen window has passed or the person was not reached.</p>` : "");
    $("#dd").innerHTML = caseDetail(c, {actions});
    bindPrev($("#dd"), c, () => {});
    if ($("#reop")) $("#reop").onclick = () => { const m = tick(); patch(c, {reopen: m, st: 0, loop: null, loopRes: null, close: null}, {m, t: "Reopened by the helpdesk", cls: "esc", s: S.user.name}); desk(); };
  });
}

/* ---------------------------------------------------------------- case manager phone app */
function phone(tab = "inbox", openNo = null) {
  const d = S.d, u = S.user;
  const mine = d.C.filter(c => c.cm === u.i && c.valid !== false);
  const pending = mine.filter(c => c.st === 0).sort((a, b) => b.t - a.t);
  const active = mine.filter(c => c.st === 1 || c.st === 2).sort((a, b) => deadline(a) - deadline(b));
  const done = mine.filter(c => c.st === 3).sort((a, b) => (b.close || 0) - (a.close || 0)).slice(0, 60);
  const month = mine.filter(c => monthOf(c.t) === "2022-12");
  $("#main").innerHTML = `<div class="phonewrap"><div class="phone"><div class="screen">
      <div class="pbar"><div class="r"><b>CFM cases</b><span style="font-size:12px;opacity:.8">${esc(u.name)}</span></div>
        <div class="ptabs"><button data-t="inbox" class="${tab === "inbox" ? "on" : ""}">New${pending.length ? `<span class="badge">${pending.length}</span>` : ""}</button>
          <button data-t="active" class="${tab === "active" ? "on" : ""}">Working (${active.length})</button><button data-t="done" class="${tab === "done" ? "on" : ""}">Closed</button></div></div>
      <div class="pbody" id="pb"></div></div></div>
    <div class="grid"><div class="kpis" style="grid-template-columns:repeat(3,1fr);margin:0">
        <div class="kpi"><div class="n">${month.length}</div><div class="l">Cases in December</div></div>
        <div class="kpi kg"><div class="n">${mine.length ? Math.round(mine.filter(metDeadline).length / mine.length * 100) : 0}%</div><div class="l">Closed on time in 2022</div></div>
        <div class="kpi kb"><div class="n">${mine.filter(overdue).length}</div><div class="l">Overdue now</div></div></div>
      <div class="panel"><h3>How it works</h3><p style="margin:0 0 6px">New cases from the helpdesks arrive here with a notification. Open one, move it to <b>In progress</b>, or <b>In review</b> if it needs further attention.</p>
        <p style="margin:0 0 6px">To close it, record the outcome and the resolution. The case goes back to the helpdesk, who calls the person and closes the loop.</p>
        <p class="muted" style="margin:0">If a case is not closed by the deadline on its label, it escalates to ${u.mgr != null ? esc(d.U[u.mgr].name) : "your manager"}.</p></div>
      <div class="panel"><h3>Your cases by complaint, 2022</h3><div class="chart" id="pc" style="height:230px"></div></div></div></div>`;
  $$(".ptabs button").forEach(b => b.onclick = () => phone(b.dataset.t));
  const listOf = tab === "inbox" ? pending : tab === "active" ? active : done;
  const pb = $("#pb");
  const showList = () => {
    pb.innerHTML = listOf.map(c => `<div class="pitem ${tab === "inbox" ? "new" : ""}" data-no="${c.no}"><div style="display:flex;justify-content:space-between;gap:6px"><b class="t" style="font-size:13.5px">${esc(L(c).label)}</b>${sevChip(L(c).severity)}</div>
      <div class="muted" style="font-size:12px">#${c.no} · ${esc(d.D[c.desk].name.replace(" feedback desk", ""))} · ${fmtT(c.t)}</div>
      <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap">${stChip(stage(c))} ${sensChip(c)} ${overChip(c) || (c.close == null ? `<span class="chip" style="background:#F3F4F8">due ${fmtD(deadline(c))}</span>` : "")}</div></div>`).join("") ||
      `<p class="muted" style="padding:16px">${tab === "inbox" ? "No new cases. Log one as a helpdesk user to see it arrive here." : "Nothing here."}</p>`;
    $$(".pitem", pb).forEach(el => el.onclick = () => openCase(d.byNo.get(+el.dataset.no)));
  };
  const openCase = c => {
    const p = person(c), lab = L(c);
    const sel = {st: c.st, out: c.out ?? "", text: resolutionText(c)};
    pb.innerHTML = `<div style="padding:12px 14px"><button class="btn small ghost" id="bk">← Back</button>
      <h3 style="font-size:16px;margin:8px 0 4px">${esc(lab.label)}</h3><div style="display:flex;gap:4px;flex-wrap:wrap">${sevChip(lab.severity)} ${sensChip(c)} ${overChip(c)}</div>
      <div class="kv" style="margin-top:10px;grid-template-columns:96px 1fr"><span>Case</span><span class="mono">${c.no}</span><span>Person</span><span>${esc(pname(p))}<br><span class="mono muted">${p ? p.id : ""}</span></span>
        <span>Desk</span><span>${esc(d.D[c.desk].name)}</span><span>Logged</span><span>${fmtT(c.t)}</span><span>Deadline</span><span>${fmtT(deadline(c))}</span>${c.note ? `<span>Note</span><span>${esc(c.note)}</span>` : ""}</div>
      <div class="step" style="margin-top:14px">Status</div>
      <div class="pstatus">${d.statuses.map((s, i) => `<button data-s="${i}" class="${sel.st === i ? "on" : ""}">${s}</button>`).join("")}</div>
      <div id="closebox"></div><div id="perr2"></div>
      <button class="btn primary" id="save" style="width:100%;margin-top:10px;padding:10px">Save</button><div id="psaved"></div></div>`;
    const drawClose = () => {
      $("#closebox").innerHTML = sel.st === 3 ? `<div class="step" style="margin-top:8px">Outcome</div><select id="po" style="width:100%"><option value="">Choose…</option>${d.outcomes.map((o, i) => `<option value="${i}" ${String(sel.out) === String(i) ? "selected" : ""}>${o}</option>`).join("")}</select>
        <div class="step" style="margin-top:10px">Resolution (what the helpdesk will tell the person)</div>
        <select id="ptpl" style="width:100%;margin-bottom:6px"><option value="">Use a template…</option>${d.resolutions[lab.id].map((r, i) => `<option value="${i}">${esc(r)}</option>`).join("")}</select>
        <textarea id="pt">${esc(sel.text)}</textarea>` : "";
      if (sel.st === 3) {
        $("#po").onchange = e => sel.out = e.target.value;
        $("#ptpl").onchange = e => { if (e.target.value !== "") { sel.text = d.resolutions[lab.id][+e.target.value]; $("#pt").value = sel.text; } };
        $("#pt").oninput = e => sel.text = e.target.value;
      }
    };
    $$(".pstatus button", pb).forEach(b => b.onclick = () => { sel.st = +b.dataset.s; $$(".pstatus button", pb).forEach(x => x.classList.toggle("on", x === b)); drawClose(); });
    $("#bk").onclick = () => phone(tab);
    $("#save").onclick = () => {
      if (sel.st === 3 && (sel.out === "" || !sel.text.trim())) { $("#perr2").innerHTML = '<div class="err" style="margin-top:8px">Choose an outcome and write the resolution before closing.</div>'; return; }
      const m = tick(), f = {st: sel.st};
      if (c.first == null && sel.st > 0) f.first = m;
      if (sel.st === 2 && c.review == null) f.review = m;
      if (sel.st === 3) { f.close = m; if (c.close1 == null) f.close1 = m; f.out = +sel.out; f.resText = sel.text.trim(); }
      patch(c, f, {m, t: sel.st === 3 ? "Closed by the case manager" : `Status set to ${d.statuses[sel.st]}`, cls: sel.st === 3 ? "done" : sel.st === 2 ? "rev" : "", s: `on the phone app by ${u.name}`});
      $("#psaved").innerHTML = `<div class="ok" style="margin-top:8px">Saved. ${sel.st === 3 ? "The helpdesk will call the person back." : ""}</div>`;
      setTimeout(() => phone(sel.st === 3 ? "done" : "active"), 900);
    };
    drawClose();
  };
  showList();
  if (openNo) { const c = d.byNo.get(openNo); if (c) openCase(c); }
  const labs = [...new Set(mine.map(c => c.lab))];
  chart($("#pc"), {type: "bar", data: {labels: labs.map(i => d.L[i].label), datasets: [{data: labs.map(i => mine.filter(c => c.lab === i).length), backgroundColor: COL.accent, borderRadius: 3}]},
    options: {indexAxis: "y", maintainAspectRatio: false, plugins: {legend: {display: false}}, scales: {x: {grid: {color: COL.line}}, y: {grid: {display: false}}}}});
}

/* ---------------------------------------------------------------- start */
fetch("data/app.json").then(r => r.json()).then(data => {
  build(data);
  let email = null;
  try { email = sessionStorage.getItem("cfm-user"); } catch (e) {}
  const u = email && S.d.U.find(x => x.email === email);
  if (u) { S.user = u; nav(PAGES[u.role][0]); } else signIn();
}).catch(err => { $("#app").innerHTML = `<div class="signin"><div class="err">Could not load the data: ${esc(err.message)}</div></div>`; });
