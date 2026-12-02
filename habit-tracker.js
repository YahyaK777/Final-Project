/* Daily Habit Tracker.
   Habit = { id, name, category, type: "positive"|"negative", days: [0..6] (0 = Sunday), done: ["2026-11-17", ...] }
   All dates are LOCAL "YYYY-MM-DD" strings (see dkey in shared/common.js). */
const CATS = {
  Health: { i: "droplet", c: "#0d9488" }, Fitness: { i: "dumbbell", c: "#ea580c" }, Learning: { i: "book", c: "#4f46e5" },
  Work: { i: "briefcase", c: "#0284c7" }, Mindfulness: { i: "leaf", c: "#16a34a" }, Personal: { i: "heart", c: "#db2777" }
};
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const KEYS = ["habits", "habitSettings", "theme"];

// ---- sample data (deterministic, relative to today so it always looks fresh) ----
function seedHabits() {
  const r = rng(11), defs = [
    ["Drink 3L of water", "Health", "positive", ALL_DAYS, .9], ["Read 20 pages", "Learning", "positive", ALL_DAYS, .78],
    ["Workout", "Fitness", "positive", [1, 3, 5, 6], .88], ["Meditate 10 minutes", "Mindfulness", "positive", ALL_DAYS, .72],
    ["Study JavaScript", "Learning", "positive", [1, 2, 3, 4, 5], .84], ["Plan tomorrow", "Work", "positive", [0, 1, 2, 3, 4], .66],
    ["No sugary drinks", "Health", "negative", ALL_DAYS, .8], ["Limit social media", "Personal", "negative", ALL_DAYS, .62]];
  return defs.map(([name, category, type, days, p], idx) => {
    const done = [];
    for (let i = 300; i >= 1; i--) { const d = addDays(new Date(), -i); if (days.includes(d.getDay()) && r() < p) done.push(dkey(d)); }
    if (idx === 0 || idx === 2) for (let i = 1; i <= 14; i++) { const d = addDays(new Date(), -i), k = dkey(d); if (days.includes(d.getDay()) && !done.includes(k)) done.push(k); }
    if (idx % 3 === 0 && days.includes(new Date().getDay())) done.push(todayKey());   // some already done today, others pending
    return { id: Date.now() + idx, name, category, type, days, done: [...new Set(done)].sort() };
  });
}
if (localStorage.getItem("habits") === null) { save("habits", seedHabits()); save("habitSettings", { userName: "Aarav" }); }

// Load saved habits; upgrades older formats (completedDate -> done[], missing days/type)
let habits = load("habits", []).filter(h => h && h.name).map((h, i) => ({
  id: Number(h.id) || Date.now() + i, name: String(h.name), category: CATS[h.category] ? h.category : "Personal",
  type: h.type === "negative" ? "negative" : "positive", days: Array.isArray(h.days) && h.days.length ? h.days : ALL_DAYS,
  done: Array.isArray(h.done) ? h.done : (h.completedDate ? [h.completedDate] : [])
}));
let settings = Object.assign({ userName: "" }, load("habitSettings", {}));
let editId = null, calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1), selDay = todayKey(), range = "week", query = "";
let progChart = null, weekChart = null, monthChart = null, catChart = null;
const saveHabits = () => save("habits", habits);

// ---- calculations ----
const isDue = (h, k) => h.days.includes(parseKey(k).getDay());                  // is the habit scheduled on this date?
const dueOn = k => habits.filter(h => isDue(h, k));
const doneOn = (k, list = dueOn(k)) => list.filter(h => h.done.includes(k)).length;
function rate(keys, list = habits) {                                           // % of scheduled habit-days completed over the given dates
  let due = 0, done = 0;
  keys.forEach(k => { const d = list.filter(h => isDue(h, k)); due += d.length; done += doneOn(k, d); });
  return due ? Math.round(done / due * 100) : 0;
}
const lastKeys = n => Array.from({ length: n }, (_, i) => dkey(addDays(new Date(), -(n - 1 - i))));
// Streak = consecutive SCHEDULED days completed. Unscheduled days are skipped; a missed scheduled day breaks it.
function streaks(h) {
  const s = new Set(h.done); let cur = 0, best = 0, run = 0; if (!s.size) return { cur, best };
  const today = todayKey();
  for (let d = parseKey([...s].sort()[0]); dkey(d) <= today; d = addDays(d, 1)) {        // longest: walk forward from the first completion
    const k = dkey(d); if (!isDue(h, k)) continue;
    if (s.has(k)) { run++; best = Math.max(best, run); } else if (k !== today) run = 0;
  }
  for (let d = new Date(), n = 0; n < 3660; d = addDays(d, -1), n++) {                  // current: walk back from today
    const k = dkey(d); if (!isDue(h, k)) continue;
    if (s.has(k)) cur++; else if (k !== today) break;                                    // today not done yet does not break the streak
  }
  return { cur, best };
}
function motivation(p, total) {
  if (!habits.length) return "Add your first habit and start building your streak.";
  if (!total) return "Nothing scheduled today. Rest well, you've earned it.";
  if (p === 100) return "Perfect day! Every habit completed. Keep the momentum going.";
  if (p >= 50) return "Great progress! You're more than halfway there. Finish strong.";
  if (p > 0) return "Good start! One more habit builds momentum.";
  return "A fresh day. Complete your first habit to get going.";
}
const scheduleText = h => h.days.length === 7 ? "Daily" : h.days.length === 5 && !h.days.includes(0) && !h.days.includes(6) ? "Weekdays" : h.days.map(d => DAYS[d]).join(", ");
const matches = h => h.name.toLowerCase().includes(query);

// ---- rendering ----
function habitRow(h, t) {
  const c = CATS[h.category], s = streaks(h), d = h.done.includes(t);
  return `<div class="habit ${d ? "done" : ""} ${h.type === "negative" ? "brk" : ""}"><span class="hic" style="--c:${c.c}">${ic(c.i, 20)}</span>
    <div class="hmeta"><b>${esc(h.name)}</b><small><span>${ic("calendar", 13)}${scheduleText(h)}</span><span class="fire">${ic("flame", 13)}${s.cur}-day streak</span></small></div>
    <label class="check"><input type="checkbox" data-id="${h.id}" ${d ? "checked" : ""} aria-label="Mark ${esc(h.name)} done"><span>${ic("check", 16)}</span></label></div>`;
}
const emptyBox = (icon, title, text, btn = "") => `<div class="empty"><span class="chip">${ic(icon, 22)}</span><b>${title}</b>${text}${btn}</div>`;
function renderDash() {
  const t = todayKey(), due = dueOn(t), done = doneOn(t, due), total = due.length, p = total ? Math.round(done / total * 100) : 0, hr = new Date().getHours();
  const name = settings.userName ? ", " + settings.userName : "";
  $("greet").textContent = (hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening") + name;
  $("msg").textContent = motivation(p, total);
  $("sPct").textContent = p + "%"; $("sActive").textContent = habits.length; $("sDone").textContent = done; $("sLeft").textContent = total - done;
  const all = habits.map(streaks), best = Math.max(0, ...all.map(s => s.best));
  $("stCur").textContent = Math.max(0, ...all.map(s => s.cur)); $("stBest").textContent = best; $("stTotal").textContent = habits.reduce((n, h) => n + h.done.length, 0);
  $("sideStreak").textContent = Math.max(0, ...all.map(s => s.cur)) + " days";
  [["pos", "positive", "Nothing to build today", "Add a habit you want to build."], ["neg", "negative", "Nothing to break today", "Add a habit you want to quit or limit."]].forEach(([id, type, ti, tx]) => {
    const list = due.filter(h => h.type === type && matches(h)), all = due.filter(h => h.type === type);
    $(id + "Tag").textContent = all.filter(h => h.done.includes(t)).length + " / " + all.length + " done";
    $(id + "List").innerHTML = list.length ? list.map(h => habitRow(h, t)).join("") : emptyBox("target", query && all.length ? "No match" : ti, query && all.length ? "Try a different search." : tx, query ? "" : '<br><button class="btn alt sm" data-act="new">Add habit</button>');
  });
  renderCal($("dashCal"), "all", false); $("dashCalTitle").textContent = calMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  if ($("view-dashboard").classList.contains("active")) renderProgress();
}
function renderProgress() {
  const labels = [], pos = [], neg = [], P = habits.filter(h => h.type === "positive"), N = habits.filter(h => h.type === "negative");
  if (range === "year") {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1), keys = [];
      for (let x = new Date(d); x.getMonth() === d.getMonth() && dkey(x) <= todayKey(); x = addDays(x, 1)) keys.push(dkey(x));
      labels.push(d.toLocaleDateString("en-IN", { month: "short" })); pos.push(rate(keys, P)); neg.push(rate(keys, N));
    }
  } else lastKeys(range === "week" ? 7 : 30).forEach(k => { labels.push(range === "week" ? parseKey(k).toLocaleDateString("en-IN", { weekday: "short" }) : parseKey(k).getDate()); pos.push(rate([k], P)); neg.push(rate([k], N)); });
  const line = (label, data, color) => ({ label, data, borderColor: color, backgroundColor: color + "22", fill: true, tension: .4, pointRadius: range === "week" ? 3 : 0, borderWidth: 2.5 });
  const sets = [line("Build", pos, cssVar("--build"))]; if (N.length) sets.push(line("Break", neg, cssVar("--break")));
  progChart = makeChart(progChart, "progChart", { type: "line", data: { labels, datasets: sets }, options: { interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.dataset.label + ": " + c.parsed.y + "%" } } }, scales: { y: { min: 0, max: 100, ticks: { callback: v => v + "%", stepSize: 25 } }, x: { grid: { display: false } } } } });
}
function renderList() {
  const c = $("catFilter").value, list = habits.filter(h => (c === "all" || h.category === c) && matches(h)), t = todayKey();
  $("habitList").innerHTML = list.length ? list.map(h => {
    const k = CATS[h.category], s = streaks(h);
    return `<div class="habit"><span class="hic" style="--c:${k.c}">${ic(k.i, 20)}</span><div class="hmeta"><b>${esc(h.name)}</b><small><span>${ic("calendar", 13)}${scheduleText(h)}${isDue(h, t) ? "" : " (rest day)"}</span><span class="fire">${ic("flame", 13)}${s.cur} now</span><span>${ic("trophy", 13)}${s.best} best</span></small></div>
      <span class="tag">${esc(h.category)}</span><span class="tag bst">${h.type === "negative" ? "Break" : "Build"}</span>
      <button class="tool" data-act="edit" data-id="${h.id}" aria-label="Edit ${esc(h.name)}">${ic("pencil")}</button><button class="tool d" data-act="del" data-id="${h.id}" aria-label="Delete ${esc(h.name)}">${ic("trash")}</button></div>`;
  }).join("") : emptyBox("habits", habits.length ? "No habits match" : "No habits yet", habits.length ? "Try another search or category." : "Create your first habit to start tracking.", habits.length ? "" : '<br><button class="btn" data-act="new">Add your first habit</button>');
}
// One calendar builder used by the dashboard (small) and the Calendar page (clickable)
function renderCal(el, habitId, interactive) {
  const y = calMonth.getFullYear(), m = calMonth.getMonth(), t = todayKey(), one = habitId === "all" ? null : habits.find(h => String(h.id) === String(habitId));
  let html = DAYS.map(d => `<div class="h">${d[0]}</div>`).join("") + "<i></i>".repeat(new Date(y, m, 1).getDay());
  for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) {
    const k = y + "-" + pad(m + 1) + "-" + pad(d); let lvl = 0;
    if (k <= t) { if (one) lvl = one.done.includes(k) ? 4 : isDue(one, k) ? 1 : 0; else { const n = dueOn(k).length, x = doneOn(k); lvl = !n ? 0 : x === n ? 4 : x / n >= .75 ? 3 : x ? 2 : 1; } }
    html += `<button data-k="${k}" class="l${lvl} ${k === t ? "today" : ""} ${interactive && k === selDay ? "sel" : ""}" aria-label="${k}">${d}</button>`;
  }
  el.innerHTML = html;
}
function renderCalendarPage() {
  const sel = $("calHabit"), keep = sel.value || "all";
  sel.innerHTML = '<option value="all">All habits</option>' + habits.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join("");
  sel.value = habits.some(h => String(h.id) === keep) ? keep : "all";
  $("calTitle").textContent = calMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  renderCal($("cal"), sel.value, true);
  const k = selDay, due = dueOn(k), t = todayKey();
  $("dayTitle").textContent = parseKey(k).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  $("dayDetail").innerHTML = due.length ? due.map(h => { const ok = h.done.includes(k), state = ok ? "ok" : k < t ? "miss" : "pend";
    return `<div class="day-row"><span class="st ${state}">${ic(ok ? "check" : k < t ? "x" : "hourglass", 14)}</span><span class="hmeta"><b>${esc(h.name)}</b></span><span class="tag">${ok ? "Done" : k < t ? "Missed" : "Pending"}</span></div>`; }).join("")
    : emptyBox("calendar", "Nothing scheduled", "No habits are scheduled on this day.");
}
function renderAnalytics() {
  const w = lastKeys(7), m = lastKeys(30);
  $("aWeek").textContent = rate(w) + "%"; $("aMonth").textContent = rate(m) + "%";
  $("aBest").textContent = Math.max(0, ...habits.map(h => streaks(h).best)); $("aTotal").textContent = habits.reduce((n, h) => n + h.done.length, 0);
  if (!$("view-analytics").classList.contains("active")) return;
  const pri = cssVar("--pri");
  weekChart = makeChart(weekChart, "weekChart", { type: "bar", data: { labels: w.map(k => parseKey(k).toLocaleDateString("en-IN", { weekday: "short" })), datasets: [{ label: "Completed", data: w.map(k => doneOn(k)), backgroundColor: pri, borderRadius: 8, maxBarThickness: 34 }] }, options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } } });
  monthChart = makeChart(monthChart, "monthChart", { type: "line", data: { labels: m.map(k => parseKey(k).getDate()), datasets: [{ label: "Completion %", data: m.map(k => rate([k])), borderColor: cssVar("--ok"), backgroundColor: cssVar("--ok") + "22", fill: true, tension: .4, pointRadius: 0, borderWidth: 2.5 }] }, options: { plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 100, ticks: { callback: v => v + "%" } }, x: { grid: { display: false } } } } });
  const byCat = {}; habits.forEach(h => byCat[h.category] = (byCat[h.category] || 0) + h.done.filter(k => m.includes(k)).length);
  const names = Object.keys(byCat).filter(n => byCat[n] > 0);
  catChart = makeChart(catChart, "catChart", { type: "doughnut", data: { labels: names, datasets: [{ data: names.map(n => byCat[n]), backgroundColor: names.map(n => CATS[n].c), borderWidth: 3, borderColor: cssVar("--card") }] }, options: { cutout: "68%", plugins: { legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 8 } } } } });
  const perf = habits.map(h => ({ h, p: rate(m, [h]) })).sort((a, b) => b.p - a.p);
  $("perfList").innerHTML = perf.length ? perf.map(({ h, p }) => `<div class="perf"><b>${esc(h.name)}</b><div class="bar"><i style="width:${p}%"></i></div><span class="muted sm" style="text-align:right">${p}%</span></div>`).join("") : emptyBox("chart", "No data yet", "Add habits to see performance.");
}
const renderAll = () => { renderDash(); renderList(); renderCalendarPage(); renderAnalytics(); $("avatar").textContent = (settings.userName || "A").charAt(0).toUpperCase(); };

// ---- actions ----
function toggle(id, checked) {
  const h = habits.find(x => x.id === id), t = todayKey(); if (!h || !isDue(h, t)) return;
  h.done = h.done.filter(k => k !== t);                       // remove first so a date can never be stored twice
  if (checked) h.done.push(t);
  saveHabits(); renderAll(); if (checked) toast("Nice! " + h.name + " done");
}
const selectedDays = () => [...document.querySelectorAll("#hDays input:checked")].map(i => Number(i.value));
const setDays = arr => document.querySelectorAll("#hDays input").forEach(i => i.checked = arr.includes(Number(i.value)));
function openForm(h) {
  editId = h ? h.id : null; $("hName").value = h ? h.name : ""; $("hCat").value = h ? h.category : "Health"; setDays(h ? h.days : ALL_DAYS);
  document.querySelector(`input[name=hType][value=${h && h.type === "negative" ? "negative" : "positive"}]`).checked = true;
  $("hErr").textContent = ""; $("formTitle").textContent = h ? "Edit habit" : "New habit"; $("hSubmit").textContent = h ? "Save changes" : "Add habit";
  $("habitModal").showModal(); $("hName").focus();
}
$("habitForm").onsubmit = e => {
  e.preventDefault();
  const name = $("hName").value.trim(), days = selectedDays(), type = document.querySelector("input[name=hType]:checked").value, err = m => { $("hErr").textContent = m; };
  if (!name) return err("Please enter a habit name.");
  if (!days.length) return err("Choose at least one day for this habit.");
  if (habits.some(h => h.id !== editId && h.name.toLowerCase() === name.toLowerCase())) return err("This habit already exists.");
  const rec = { name, category: $("hCat").value, type, days };
  if (editId) Object.assign(habits.find(x => x.id === editId), rec); else habits.push(Object.assign({ id: Date.now(), done: [] }, rec));
  saveHabits(); $("habitModal").close(); renderAll(); toast(editId ? "Habit updated" : "Habit added");
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  if (b.dataset.act === "new") return openForm(null);
  const id = Number(b.dataset.id), h = habits.find(x => x.id === id); if (!h) return;
  if (b.dataset.act === "edit") openForm(h);
  else if (confirm('Delete "' + h.name + '"? Its history will be lost.')) { habits = habits.filter(x => x.id !== id); saveHabits(); renderAll(); toast("Habit deleted"); }
});
document.addEventListener("change", e => { if (e.target.matches("input[type=checkbox][data-id]")) toggle(Number(e.target.dataset.id), e.target.checked); });
$("search").oninput = e => { query = e.target.value.trim().toLowerCase(); renderDash(); renderList(); };
$("catFilter").onchange = renderList; $("calHabit").onchange = renderCalendarPage;
$("rangeSeg").onclick = e => { const b = e.target.closest("[data-range]"); if (!b) return; range = b.dataset.range; document.querySelectorAll("#rangeSeg button").forEach(x => x.classList.toggle("on", x === b)); renderProgress(); };
const moveMonth = n => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + n, 1); renderDash(); renderCalendarPage(); };
$("dPrev").onclick = () => moveMonth(-1); $("dNext").onclick = () => moveMonth(1); $("calPrev").onclick = () => moveMonth(-1); $("calNext").onclick = () => moveMonth(1);
$("cal").onclick = e => { const b = e.target.closest("[data-k]"); if (b) { selDay = b.dataset.k; renderCalendarPage(); } };
$("dashCal").onclick = e => { const b = e.target.closest("[data-k]"); if (b) { selDay = b.dataset.k; showView("calendar"); } };

// ---- settings ----
$("nameForm").onsubmit = e => { e.preventDefault(); settings.userName = $("uName").value.trim(); save("habitSettings", settings); renderAll(); toast("Name saved"); };
$("backupBtn").onclick = () => backupData("habit-tracker", KEYS);
$("restoreBtn").onclick = () => $("restoreFile").click();
$("restoreFile").onchange = e => restoreData(e.target.files[0], "habit-tracker", KEYS);
$("sampleBtn").onclick = () => { if (confirm("Replace your current data with sample data?")) { habits = seedHabits(); settings.userName = settings.userName || "Aarav"; saveHabits(); save("habitSettings", settings); $("uName").value = settings.userName; renderAll(); toast("Sample data loaded"); } };
$("resetBtn").onclick = () => { if (confirm("Reset ALL progress and streaks? Your habits will be kept.")) { habits.forEach(h => h.done = []); saveHabits(); renderAll(); toast("Progress reset"); } };
$("wipeBtn").onclick = () => { if (confirm("Delete ALL habits and progress? This cannot be undone.")) { habits = []; saveHabits(); renderAll(); toast("All habits deleted"); } };

// ---- start ----
$("hCat").innerHTML = Object.keys(CATS).map(c => `<option>${c}</option>`).join("");
$("catFilter").innerHTML = '<option value="all">All categories</option>' + Object.keys(CATS).map(c => `<option>${c}</option>`).join("");
$("hDays").innerHTML = DAYS.map((d, i) => `<label><input type="checkbox" value="${i}" checked>${d}</label>`).join("");
$("uName").value = settings.userName;
setupShell(renderAll); renderAll();
