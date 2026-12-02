/* FinTrack - My Budget Planner.
   Transaction = { id, title, amount, type: "income"|"expense", category, date: "YYYY-MM-DD" }
   Settings    = { budget, userName, goals: [{ id, name, target, saved }] }
   Every change follows one loop: update data -> save to LocalStorage -> re-render. */
const CAT = {
  Food: { i: "utensils", c: "#f59e0b" }, Rent: { i: "home", c: "#6366f1" }, Travel: { i: "plane", c: "#0ea5e9" }, Shopping: { i: "bag", c: "#ec4899" },
  Bills: { i: "receipt", c: "#64748b" }, Entertainment: { i: "film", c: "#8b5cf6" }, Education: { i: "cap", c: "#14b8a6" }, Health: { i: "heart", c: "#ef4444" },
  Salary: { i: "banknote", c: "#16a34a" }, Freelance: { i: "laptop", c: "#0d9488" }, Investments: { i: "up", c: "#7c6cf2" }, Other: { i: "dots", c: "#94a3b8" }
};
const EXP = ["Food", "Rent", "Travel", "Shopping", "Bills", "Entertainment", "Education", "Health", "Other"], INC = ["Salary", "Freelance", "Investments", "Other"];
const KEYS = ["budgetTransactions", "budgetSettings", "theme"];

const money = v => (v < 0 ? "-" : "") + "₹" + Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: Math.abs(v) % 1 ? 2 : 0, maximumFractionDigits: 2 });
const moneyHTML = v => { const [i, d] = Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split("."); return (v < 0 ? "-" : "") + "₹" + i + '<span class="dec">.' + d + "</span>"; };
const round2 = n => Math.round(n * 100) / 100;

// ---- sample data (relative to today, so it always looks current) ----
function seedData() {
  const r = rng(5), tx = [], now = new Date(); let id = Date.now();
  for (let m = 5; m >= 0; m--) {
    const base = new Date(now.getFullYear(), now.getMonth() - m, 1), D = n => new Date(base.getFullYear(), base.getMonth(), n);
    const add = (n, title, amount, type, category) => { const d = D(n); if (dkey(d) <= todayKey()) tx.push({ id: id++, title, amount: round2(amount), type, category, date: dkey(d) }); };
    add(1, "Monthly salary", 62000, "income", "Salary"); add(2, "House rent", 18000, "expense", "Rent");
    add(5, "Electricity bill", 1200 + r() * 900, "expense", "Bills"); add(6, "Internet & mobile", 1098, "expense", "Bills"); add(4, "Gym membership", 1500, "expense", "Health");
    if (r() < .75) add(12 + Math.floor(r() * 6), "Freelance project", 6000 + r() * 9000, "income", "Freelance");
    if (r() < .55) add(20, "Mutual fund returns", 800 + r() * 1200, "income", "Investments");
    ["Big Basket groceries", "Vegetables & fruits", "DMart monthly stock", "Fresh market"].forEach((t, i) => add(3 + i * 7, t, 700 + r() * 1600, "expense", "Food"));
    ["Swiggy order", "Cafe Coffee Day", "Dinner at Barbeque Nation"].forEach((t, i) => add(8 + i * 6, t, 250 + r() * 900, "expense", "Food"));
    add(7, "Metro card recharge", 500, "expense", "Travel"); add(15, "Uber rides", 400 + r() * 900, "expense", "Travel"); add(22, "Petrol", 900 + r() * 700, "expense", "Travel");
    add(9, "Netflix", 199, "expense", "Entertainment"); add(10, "Spotify", 119, "expense", "Entertainment"); if (r() < .7) add(14, "Movie tickets", 500 + r() * 400, "expense", "Entertainment");
    add(11 + Math.floor(r() * 8), ["Amazon order", "Myntra clothes", "Croma earphones"][Math.floor(r() * 3)], 900 + r() * 3200, "expense", "Shopping");
    if (r() < .5) add(18, "Pharmacy", 300 + r() * 700, "expense", "Health"); if (m % 2 === 0) add(13, "Udemy course", 449 + r() * 500, "expense", "Education");
  }
  const spent = tx.filter(t => t.type === "expense" && t.date.slice(0, 7) === todayKey().slice(0, 7)).reduce((s, t) => s + t.amount, 0);
  return { tx, cfg: { budget: Math.max(25000, Math.ceil(spent / .72 / 1000) * 1000), userName: "Aarav", goals: [
    { id: id++, name: "MacBook Pro", target: 150000, saved: 62000 }, { id: id++, name: "Goa trip", target: 40000, saved: 28500 }, { id: id++, name: "Emergency fund", target: 200000, saved: 85000 }] } };
}
if (localStorage.getItem("budgetTransactions") === null) { const s = seedData(); save("budgetTransactions", s.tx); save("budgetSettings", s.cfg); }

// Load + clean saved data (also upgrades the older single-goal format)
let tx = load("budgetTransactions", []).filter(t => t && Number(t.amount) > 0 && (t.type === "income" || t.type === "expense")).map(t => ({
  id: Number(t.id) || Date.now(), title: String(t.title || "Untitled"), amount: Number(t.amount), type: t.type, category: CAT[t.category] ? t.category : "Other",
  date: /^\d{4}-\d\d-\d\d$/.test(t.date) ? t.date : dkey(new Date(Number(t.id) || Date.now()))
}));
let cfg = Object.assign({ budget: 0, userName: "", goals: [] }, load("budgetSettings", {}));
if (!Array.isArray(cfg.goals)) cfg.goals = [];
if (cfg.goalTarget > 0 && !cfg.goals.length) cfg.goals.push({ id: Date.now(), name: cfg.goalName || "Savings goal", target: cfg.goalTarget, saved: cfg.goalSaved || 0 });
["goalName", "goalTarget", "goalSaved"].forEach(k => delete cfg[k]);
const PAGE = 20; let shown = PAGE, editId = null, editGoal = null, fundGoal = null, flowN = 6, flowChart = null, pieChart = null;
const saveTx = () => save("budgetTransactions", tx), saveCfg = () => save("budgetSettings", cfg);

// ---- calculations ----
const sum = (list, type) => list.filter(t => t.type === type).reduce((s, t) => s + t.amount, 0);
const net = list => sum(list, "income") - sum(list, "expense");
const ym = () => $("month").value || todayKey().slice(0, 7);
const shiftMonth = (key, n) => { const [y, m] = key.split("-").map(Number), d = new Date(y, m - 1 + n, 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };
const inMonth = key => tx.filter(t => t.date.slice(0, 7) === key);
const monthName = (key, long) => parseKey(key + "-01").toLocaleDateString("en-IN", { month: long ? "long" : "short", year: long ? "numeric" : "2-digit" });
const fmtDate = k => parseKey(k).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
function expenseByCategory(list) { const o = {}; list.filter(t => t.type === "expense").forEach(t => o[t.category] = (o[t.category] || 0) + t.amount); return Object.entries(o).sort((a, b) => b[1] - a[1]); }
function trendChip(now, before, goodWhenUp) {                    // "↑ 12.1% vs last month"
  if (!before) return '<span class="trend flat">–</span> no data last month';
  const pc = (now - before) / Math.abs(before) * 100;
  return `<span class="trend ${Math.abs(pc) < .05 ? "flat" : (pc >= 0) === goodWhenUp ? "up" : "down"}">${pc >= 0 ? "↑" : "↓"} ${Math.abs(pc).toFixed(1)}%</span> vs last month`;
}
const emptyBox = (icon, title, text, btn = "") => `<div class="empty"><span class="chip">${ic(icon, 22)}</span><b>${title}</b>${text}${btn}</div>`;
const barClass = p => p >= 100 ? "bad" : p >= 80 ? "warn" : "";
const catIcon = t => { const c = CAT[t.category] || CAT.Other; return `<span class="cic" style="--c:${c.c}">${ic(c.i, 18)}</span>`; };

// ---- transaction rows (shared by Recent + Transactions table) ----
function txRow(t, tools) {
  const c = CAT[t.category] || CAT.Other;
  return `<tr><td class="c-date nw muted">${fmtDate(t.date)}</td><td class="c-who"><div class="who">${catIcon(t)}<div><b>${esc(t.title)}</b><small class="mini">${fmtDate(t.date)} · ${esc(t.category)}</small></div></div></td>
    <td class="c-cat"><span class="pill" style="--c:${c.c}">${esc(t.category)}</span></td><td class="c-amt r nw ${t.type === "income" ? "pos" : "neg"}">${t.type === "income" ? "+" : "-"}${money(t.amount)}</td>
    ${tools ? `<td class="c-act"><div class="tx-tools"><button class="tool" data-act="edit" data-id="${t.id}" aria-label="Edit ${esc(t.title)}">${ic("pencil", 16)}</button><button class="tool d" data-act="del" data-id="${t.id}" aria-label="Delete ${esc(t.title)}">${ic("trash", 16)}</button></div></td>` : ""}</tr>`;
}
const goalHTML = (g, manage) => {
  const p = Math.min(100, Math.round(g.saved / g.target * 100)), done = g.saved >= g.target;
  return `<div class="goal"><div class="top"><b>${esc(g.name)}</b>${manage ? `<div class="tx-tools">${done ? '<span class="tag">Completed</span>' : `<button class="btn alt sm" data-act="fund" data-id="${g.id}">Add money</button>`}<button class="tool" data-act="editgoal" data-id="${g.id}" aria-label="Edit ${esc(g.name)}">${ic("pencil", 16)}</button><button class="tool d" data-act="delgoal" data-id="${g.id}" aria-label="Delete ${esc(g.name)}">${ic("trash", 16)}</button></div>` : `<span class="muted sm">${money(g.target)}</span>`}</div>
    <div class="bar"><i style="width:${p}%"></i></div><div class="nums"><span>${money(g.saved)} saved</span><span>${p}%${manage ? " of " + money(g.target) : ""}</span></div></div>`;
};

// ---- dashboard ----
function renderDash() {
  const m = ym(), cur = inMonth(m), inc = sum(cur, "income"), exp = sum(cur, "expense"), pm = shiftMonth(m, -1), prev = inMonth(pm);
  const upTo = key => tx.filter(t => t.date.slice(0, 7) <= key), saved = cfg.goals.reduce((s, g) => s + g.saved, 0), targets = cfg.goals.reduce((s, g) => s + g.target, 0);
  $("cBal").innerHTML = moneyHTML(net(upTo(m))); $("tBal").innerHTML = trendChip(net(upTo(m)), net(upTo(pm)), true);
  $("cInc").innerHTML = moneyHTML(inc); $("tInc").innerHTML = trendChip(inc, sum(prev, "income"), true);
  $("cExp").innerHTML = moneyHTML(exp); $("tExp").innerHTML = trendChip(exp, sum(prev, "expense"), false);
  $("cSav").innerHTML = moneyHTML(saved); $("tSav").innerHTML = cfg.goals.length ? `<span class="trend flat">${targets ? Math.round(saved / targets * 100) : 0}%</span> of ${cfg.goals.length} goal${cfg.goals.length > 1 ? "s" : ""}` : "No goals yet";
  $("monthTag").textContent = monthName(m, true);
  // budget limit banner + meter
  const p = cfg.budget > 0 ? Math.round(exp / cfg.budget * 100) : 0;
  $("budgetAlert").innerHTML = cfg.budget > 0 && p >= 100 ? `<div class="alert bad">${ic("alert")}Budget exceeded: you have spent ${p}% of your monthly budget.</div>` : cfg.budget > 0 && p >= 80 ? `<div class="alert warn">${ic("alert")}Warning: you have used ${p}% of your monthly budget.</div>` : "";
  $("dashBudget").innerHTML = cfg.budget > 0 ? `<div class="row"><b>${money(exp)} spent</b><span class="muted">of ${money(cfg.budget)} (${p}%)</span></div><div class="bar"><i class="${barClass(p)}" style="width:${Math.min(p, 100)}%"></i></div>`
    : '<div class="row"><span class="muted">No monthly budget set</span><button class="btn alt sm" data-goto="planning">Set budget</button></div>';
  // recent transactions + goals
  const recent = [...tx].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, 5);
  $("recent").innerHTML = recent.length ? `<table class="tbl"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="r">Amount</th></tr></thead><tbody>${recent.map(t => txRow(t, false)).join("")}</tbody></table>`
    : emptyBox("swap", "No transactions yet", "Add your first income or expense.", '<br><button class="btn sm" data-act="addtx">Add transaction</button>');
  $("dashGoals").innerHTML = cfg.goals.length ? cfg.goals.slice(0, 4).map(g => goalHTML(g, false)).join("") : emptyBox("target", "No savings goals", "Create a goal and watch it grow.", '<br><button class="btn sm" data-act="newgoal">New goal</button>');
  if (!$("view-dashboard").classList.contains("active")) return;
  // doughnut: this month's expenses by category
  const cats = expenseByCategory(cur), total = exp;
  $("pieEmpty").innerHTML = cats.length ? "" : emptyBox("chart", "No expenses this month", "Add an expense to see the breakdown.");
  $("donutBox").hidden = !cats.length; $("donutTotal").textContent = money(total);
  $("donutLegend").innerHTML = cats.slice(0, 6).map(([n, v]) => `<div><i style="background:${CAT[n].c}"></i><span>${n}</span><em>${Math.round(v / total * 100)}%</em></div>`).join("");
  if (cats.length) pieChart = makeChart(pieChart, "pieChart", { type: "doughnut", data: { labels: cats.map(c => c[0]), datasets: [{ data: cats.map(c => c[1]), backgroundColor: cats.map(c => CAT[c[0]].c), borderWidth: 3, borderColor: cssVar("--card") }] }, options: { cutout: "72%", plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => " " + c.label + ": " + money(c.parsed) } } } } });
  // grouped bars: income vs expense per month
  const keys = Array.from({ length: flowN }, (_, i) => shiftMonth(m, i - flowN + 1));
  flowChart = makeChart(flowChart, "barChart", { type: "bar", data: { labels: keys.map(k => parseKey(k + "-01").toLocaleDateString("en-IN", flowN > 6 ? { month: "short", year: "2-digit" } : { month: "short" })),
    datasets: [{ label: "Income", data: keys.map(k => sum(inMonth(k), "income")), backgroundColor: cssVar("--pri"), borderRadius: 7, maxBarThickness: 22 }, { label: "Expense", data: keys.map(k => sum(inMonth(k), "expense")), backgroundColor: cssVar("--pri2"), borderRadius: 7, maxBarThickness: 22 }] },
    options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => " " + c.dataset.label + ": " + money(c.parsed.y) } } }, scales: { y: { beginAtZero: true, ticks: { callback: v => "₹" + (v >= 1000 ? v / 1000 + "k" : v) } }, x: { grid: { display: false } } } } });
}

// ---- transactions page ----
function filtered() {
  const q = $("fSearch").value.trim().toLowerCase(), ty = $("fType").value, c = $("fCat").value, a = $("fFrom").value, b = $("fTo").value;
  return tx.filter(t => (ty === "all" || t.type === ty) && (c === "all" || t.category === c) && (!a || t.date >= a) && (!b || t.date <= b) && (t.title + " " + t.category).toLowerCase().includes(q))
    .sort((x, y) => y.date.localeCompare(x.date) || y.id - x.id);
}
function renderTable() {
  const list = filtered();
  $("rows").innerHTML = list.slice(0, shown).map(t => txRow(t, true)).join("");   // long lists load 20 at a time
  $("moreWrap").innerHTML = list.length > shown ? `<button class="btn line" id="moreBtn">Show more (${list.length - shown} left)</button>` : "";
  $("emptyRows").innerHTML = list.length ? "" : emptyBox("swap", tx.length ? "No transactions match your filters" : "No transactions yet", tx.length ? "Try clearing a filter." : "Add your first income or expense to get started.", tx.length ? "" : '<br><button class="btn" data-act="addtx">Add transaction</button>');
  $("count").textContent = list.length + " of " + tx.length + " transactions shown";
  $("txSummary").innerHTML = `<span>Income <b class="pos">${money(sum(list, "income"))}</b></span><span>Expenses <b class="neg">${money(sum(list, "expense"))}</b></span><span>Net <b>${money(net(list))}</b></span>`;
}

// ---- budget & goals page ----
function renderPlanning() {
  const m = ym(), cur = inMonth(m), exp = sum(cur, "expense"), p = cfg.budget > 0 ? Math.round(exp / cfg.budget * 100) : 0;
  if (document.activeElement !== $("bAmount")) $("bAmount").value = cfg.budget || "";
  const isNow = m === todayKey().slice(0, 7), left = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate() - new Date().getDate() + 1;
  $("budgetMeter").innerHTML = cfg.budget > 0 ? `<div class="row" style="display:flex;justify-content:space-between;margin-bottom:8px"><b>${money(exp)}</b><span class="muted">of ${money(cfg.budget)} · ${p}%</span></div><div class="bar big"><i class="${barClass(p)}" style="width:${Math.min(p, 100)}%"></i></div>
    <p class="sm muted" style="margin-top:10px">${exp > cfg.budget ? "Over budget by " + money(exp - cfg.budget) : money(cfg.budget - exp) + " remaining"}${isNow && exp < cfg.budget ? " · about " + money(Math.floor((cfg.budget - exp) / left)) + " per day for the next " + left + " days" : ""}</p>`
    : emptyBox("target", "No budget set", "Enter a monthly limit above to start tracking.");
  const cats = expenseByCategory(cur); $("catHint").textContent = monthName(m, true);
  $("catBars").innerHTML = cats.length ? cats.map(([n, v]) => `<div class="catbar" style="--c:${CAT[n].c}"><span class="cic" style="--c:${CAT[n].c}">${ic(CAT[n].i, 17)}</span><div><b style="font-weight:550">${n}</b><div class="bar"><i style="width:${Math.round(v / exp * 100)}%"></i></div></div><span class="muted sm nw">${money(v)}</span></div>`).join("") : emptyBox("chart", "No expenses this month", "Nothing to show yet.");
  $("goalList").innerHTML = cfg.goals.length ? cfg.goals.map(g => goalHTML(g, true)).join("") : emptyBox("trophy", "No savings goals yet", "Saving for something? Create a goal and track your progress.", '<br><button class="btn" data-act="newgoal">Create a goal</button>');
}
const showWelcome = () => { $("welcome").textContent = "Welcome back" + (cfg.userName ? ", " + cfg.userName : "") + "!"; $("avatar").textContent = (cfg.userName || "A").charAt(0).toUpperCase(); };
const renderAll = () => { showWelcome(); renderDash(); renderTable(); renderPlanning(); };

// ---- add / edit transactions (modal) ----
const txType = () => document.querySelector("input[name=tType]:checked").value;
function fillCats(selected) { const list = txType() === "income" ? INC : EXP; $("tCat").innerHTML = list.map(c => `<option>${c}</option>`).join(""); if (list.includes(selected)) $("tCat").value = selected; }
function openTx(t) {
  editId = t ? t.id : null; document.querySelector(`input[name=tType][value=${t ? t.type : "expense"}]`).checked = true; fillCats(t && t.category);
  $("tTitle").value = t ? t.title : ""; $("tAmount").value = t ? t.amount : ""; $("tDate").value = t ? t.date : todayKey(); $("tErr").textContent = "";
  $("formTitle").textContent = t ? "Edit transaction" : "Add transaction"; $("tSubmit").textContent = t ? "Save changes" : "Add"; $("txModal").showModal(); $("tTitle").focus();
}
document.querySelectorAll("input[name=tType]").forEach(r => r.onchange = () => fillCats());
$("txForm").onsubmit = e => {
  e.preventDefault();
  const title = $("tTitle").value.trim(), amount = Number($("tAmount").value), date = $("tDate").value, err = m => { $("tErr").textContent = m; };
  if (!title) return err("Please enter a description.");
  if (!Number.isFinite(amount) || amount <= 0) return err("Amount must be a number greater than 0.");
  if (amount > 1e9) return err("Amount is too large.");
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || isNaN(parseKey(date))) return err("Please choose a valid date.");
  const rec = { title, amount: round2(amount), type: txType(), category: $("tCat").value, date };
  if (editId) Object.assign(tx.find(t => t.id === editId), rec); else tx.push(Object.assign({ id: Date.now() }, rec));
  saveTx(); $("txModal").close(); renderAll(); toast(editId ? "Transaction updated" : "Transaction added");
};

// ---- goals (modals) ----
function openGoal(g) { editGoal = g ? g.id : null; $("gName").value = g ? g.name : ""; $("gTarget").value = g ? g.target : ""; $("gSaved").value = g ? g.saved : ""; $("gErr").textContent = ""; $("goalTitle").textContent = g ? "Edit goal" : "New savings goal"; $("goalModal").showModal(); $("gName").focus(); }
$("goalForm").onsubmit = e => {
  e.preventDefault(); const name = $("gName").value.trim(), target = Number($("gTarget").value), saved = Number($("gSaved").value || 0), err = m => { $("gErr").textContent = m; };
  if (!name) return err("Please enter a goal name."); if (!Number.isFinite(target) || target <= 0) return err("Target must be greater than 0."); if (!Number.isFinite(saved) || saved < 0) return err("Saved amount cannot be negative.");
  if (editGoal) Object.assign(cfg.goals.find(g => g.id === editGoal), { name, target: round2(target), saved: round2(saved) }); else cfg.goals.push({ id: Date.now(), name, target: round2(target), saved: round2(saved) });
  saveCfg(); $("goalModal").close(); renderAll(); toast("Goal saved");
};
$("fundForm").onsubmit = e => {
  e.preventDefault(); const v = Number($("fAmount").value);
  if (!Number.isFinite(v) || v <= 0) { $("fErr").textContent = "Enter an amount greater than 0."; return; }
  const g = cfg.goals.find(x => x.id === fundGoal); g.saved = round2(g.saved + v); saveCfg(); $("fundModal").close(); renderAll(); toast(money(v) + " added to " + g.name);
};

// ---- clicks, filters ----
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return; const id = Number(b.dataset.id), a = b.dataset.act;
  if (a === "addtx") return openTx(null);
  if (a === "newgoal") return openGoal(null);
  if (a === "edit") return openTx(tx.find(t => t.id === id));
  if (a === "del") { const t = tx.find(x => x.id === id); if (t && confirm('Delete "' + t.title + '"?')) { tx = tx.filter(x => x.id !== id); saveTx(); renderAll(); toast("Transaction deleted"); } return; }
  const g = cfg.goals.find(x => x.id === id); if (!g) return;
  if (a === "editgoal") openGoal(g);
  if (a === "fund") { fundGoal = id; $("fundTitle").textContent = "Add money to " + g.name; $("fAmount").value = ""; $("fErr").textContent = ""; $("fundModal").showModal(); $("fAmount").focus(); }
  if (a === "delgoal" && confirm('Delete goal "' + g.name + '"?')) { cfg.goals = cfg.goals.filter(x => x.id !== id); saveCfg(); renderAll(); toast("Goal deleted"); }
});
$("fSearch").oninput = () => { shown = PAGE; if (currentView !== "transactions") showView("transactions"); renderTable(); };
["fType", "fCat", "fFrom", "fTo"].forEach(id => $(id).oninput = () => { shown = PAGE; renderTable(); });
$("moreWrap").onclick = e => { if (e.target.closest("#moreBtn")) { shown += PAGE; renderTable(); } };
$("month").oninput = renderAll;
$("fClear").onclick = () => { ["fSearch", "fFrom", "fTo"].forEach(id => $(id).value = ""); $("fType").value = "all"; $("fCat").value = "all"; shown = PAGE; renderTable(); };
$("flowSeg").onclick = e => { const b = e.target.closest("[data-n]"); if (!b) return; flowN = Number(b.dataset.n); document.querySelectorAll("#flowSeg button").forEach(x => x.classList.toggle("on", x === b)); renderDash(); };
$("csvBtn").onclick = () => {                                // export the currently filtered transactions
  const list = filtered(); if (!list.length) { toast("There are no transactions to export."); return; }
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const lines = ["Date,Description,Category,Type,Amount"].concat(list.map(t => [t.date, q(t.title), t.category, t.type, t.amount].join(",")));
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  a.download = "transactions.csv"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(a.href); toast("CSV exported");
};
$("budgetForm").onsubmit = e => {
  e.preventDefault(); const v = Number($("bAmount").value || 0);
  if (!Number.isFinite(v) || v < 0) { $("bErr").textContent = "Enter 0 or a positive amount."; return; }
  cfg.budget = round2(v); $("bErr").textContent = ""; saveCfg(); renderAll(); toast(v ? "Budget saved" : "Budget removed");
};

// ---- settings ----
$("nameForm").onsubmit = e => { e.preventDefault(); cfg.userName = $("uName").value.trim(); saveCfg(); showWelcome(); toast("Name saved"); };
$("backupBtn").onclick = () => backupData("budget-planner", KEYS);
$("restoreBtn").onclick = () => $("restoreFile").click();
$("restoreFile").onchange = e => restoreData(e.target.files[0], "budget-planner", KEYS);
$("sampleBtn").onclick = () => { if (confirm("Replace your current data with sample data?")) { const s = seedData(); tx = s.tx; cfg = Object.assign(s.cfg, { userName: cfg.userName || "Aarav" }); saveTx(); saveCfg(); $("uName").value = cfg.userName; renderAll(); toast("Sample data loaded"); } };
$("wipeBtn").onclick = () => { if (confirm("Delete ALL transactions, budget and goals? This cannot be undone.")) { tx = []; cfg = { budget: 0, userName: cfg.userName, goals: [] }; saveTx(); saveCfg(); renderAll(); toast("All data deleted"); } };

// ---- start ----
$("month").value = todayKey().slice(0, 7); $("uName").value = cfg.userName;
$("fCat").innerHTML = '<option value="all">All categories</option>' + Object.keys(CAT).map(c => `<option>${c}</option>`).join("");
setupShell(renderAll); renderAll();
