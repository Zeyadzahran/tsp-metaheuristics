// TSP Race: replays the recording in data.js (made by record_viz.py).

const D = window.VIZ_DATA;
const YEARS = { ESO: 2025, RIME: 2023, EVO: 2023, FLA: 2023, CoatiOA: 2023 };
const FPS = 15;                    // recorded frames per second at 1x
const fmt = (x) => Math.round(x).toLocaleString("en-US");
const short = (e) => (e >= 1000 ? (e / 1000).toFixed(e >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(Math.round(e)));
const $ = (s) => document.querySelector(s);

if (!D) {
  $("#empty").hidden = false;
  throw new Error("data.js missing");
}

const ALGOS = D.algorithms;
// Colors live in style.css (--s1..--s5, validated for each theme); canvases read them from there.
const COLOR = {};
const C = {};
const cssVar = (a, i) => `var(--s${i + 1})`;
function readTheme() {
  const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
  ALGOS.forEach((a, i) => (COLOR[a] = v(`--s${i + 1}`)));
  Object.assign(C, { surface: v("--surface"), grid: v("--line-soft"), axis: v("--muted"), text2: v("--text-2"), ink: v("--ink"), cross: v("--line") });
}
const LAST = D.evals.length - 1;
const NAMES = Object.keys(D.instances);

const state = { inst: NAMES[1] || NAMES[0], frame: 0, playing: false, speed: 1, hidden: new Set(), hover: null };
const inst = () => D.instances[state.inst];
const idx = () => Math.min(LAST, Math.floor(state.frame + 1e-6));

/* ---------- helpers ---------- */
function fit(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: r.width, h: r.height };
}

// Frames are log-spaced in evaluations; convert both ways.
function frameOfEval(e) {
  const ev = D.evals;
  if (e <= ev[0]) return 0;
  for (let i = 1; i < ev.length; i++) {
    if (ev[i] >= e) {
      const a = Math.log(ev[i - 1]), b = Math.log(ev[i]);
      return i - 1 + (Math.log(e) - a) / (b - a || 1);
    }
  }
  return LAST;
}
function evalAt(f) {
  const i = Math.floor(f), t = f - i;
  if (i >= LAST) return D.evals[LAST];
  return Math.exp(Math.log(D.evals[i]) * (1 - t) + Math.log(D.evals[i + 1]) * t);
}

// Frame index of the last improvement at or before frame i
function lastImprovement(a, i) {
  const L = inst().runs[a].length;
  let k = i;
  while (k > 0 && L[k - 1] === L[i]) k--;
  return k;
}

/* ---------- header ---------- */
const instBox = $(".instances");
NAMES.forEach((name) => {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.name = name;
  b.innerHTML = `<b>${name}</b><small>${D.instances[name].cities.length} cities</small>`;
  b.onclick = () => setInstance(name);
  instBox.appendChild(b);
});

$("#maxfe").textContent = fmt(D.maxFE);
$("#scrub").max = LAST;
$("#foot-note").textContent =
  `One recorded run per algorithm (seed ${D.seed}). Statistics over 30 runs are in the project's results folder.`;

const ticks = $("#ticks");
[D.evals[0], 100, 1000, 10000, D.maxFE].forEach((e) => {
  const s = document.createElement("span");
  s.style.left = (frameOfEval(e) / LAST) * 100 + "%";
  s.textContent = short(e);
  ticks.appendChild(s);
});

/* ---------- race cards ---------- */
const cards = {};
ALGOS.forEach((a, n) => {
  const el = document.createElement("article");
  el.className = "card";
  el.style.setProperty("--c", cssVar(a, n));
  el.innerHTML = `
    <div class="top">
      <div class="name"><span class="swatch"></span>${a}<span class="year">${YEARS[a] || ""}</span></div>
      <div class="rank"></div>
    </div>
    <div class="map"><canvas></canvas></div>
    <div class="stats">
      <div class="len"><small>Tour length</small><span></span></div>
      <span class="gap"></span>
    </div>
    <div class="since"></div>`;
  $("#race").appendChild(el);
  cards[a] = {
    el, canvas: el.querySelector("canvas"), rank: el.querySelector(".rank"),
    len: el.querySelector(".len span"), gap: el.querySelector(".gap"), since: el.querySelector(".since"),
  };
});

function mapTransform(w, h) {
  const pts = inst().cities;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const pad = 14, s = Math.min((w - 2 * pad) / (x1 - x0 || 1), (h - 2 * pad) / (y1 - y0 || 1));
  const ox = (w - s * (x1 - x0)) / 2, oy = (h - s * (y1 - y0)) / 2;
  return ([x, y]) => [ox + (x - x0) * s, h - (oy + (y - y0) * s)];
}
const edgeKey = (a, b) => (a < b ? a * 1000 + b : b * 1000 + a);

function drawMap(a, i) {
  const { ctx, w, h } = fit(cards[a].canvas);
  ctx.clearRect(0, 0, w, h);
  const P = mapTransform(w, h);
  const pts = inst().cities.map(P);
  const tour = inst().runs[a].tour[i];

  ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.strokeStyle = COLOR[a]; ctx.lineWidth = 1.7;
  ctx.beginPath();
  tour.forEach((c, k) => (k ? ctx.lineTo(...pts[c]) : ctx.moveTo(...pts[c])));
  ctx.closePath(); ctx.stroke();

  // Edges that are new since the previous snapshot: what the algorithm just changed
  if (i > 0) {
    const prev = inst().runs[a].tour[i - 1];
    const old = new Set(prev.map((c, k) => edgeKey(c, prev[(k + 1) % prev.length])));
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2.4;
    ctx.beginPath();
    tour.forEach((c, k) => {
      const d = tour[(k + 1) % tour.length];
      if (!old.has(edgeKey(c, d))) { ctx.moveTo(...pts[c]); ctx.lineTo(...pts[d]); }
    });
    ctx.stroke();
  }

  ctx.fillStyle = C.axis;
  for (const [x, y] of pts) { ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill(); }
}

const ORD = ["1st", "2nd", "3rd", "4th", "5th"];
function ranking(i) {
  return [...ALGOS].sort((x, y) => inst().runs[x].length[i] - inst().runs[y].length[i]);
}

function updateCards(i) {
  const opt = inst().optimum, order = ranking(i);
  ALGOS.forEach((a) => {
    const L = inst().runs[a].length[i], c = cards[a];
    const rank = order.findIndex((b) => inst().runs[b].length[i] === L);
    c.len.textContent = fmt(L);
    c.gap.textContent = `+${((L - opt) / opt * 100).toFixed(0)}% vs optimum`;
    c.rank.textContent = i === 0 ? "Tied" : ORD[rank];
    c.el.classList.toggle("lead", rank === 0 && i > 0);
    const k = lastImprovement(a, i);
    c.since.innerHTML = i === 0 ? "Starting population"
      : k === i ? "Improving now"
      : `Last improved at <b>${fmt(D.evals[k])}</b> evaluations`;
    drawMap(a, i);
  });
}

/* ---------- narration ---------- */
const tag = (a) => `<i class="tag" style="background:${COLOR[a]}"></i><b>${a}</b>`;
const list = (xs) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);

function narrate(i) {
  const e = D.evals[i], opt = inst().optimum, R = inst().runs, order = ranking(i);
  const pct = (a) => ((R[a].length[i] - opt) / opt * 100).toFixed(0);
  if (e <= D.popSize) {
    return `All five algorithms are evaluating the same ${D.popSize} random starting tours. Their best tour is ${fmt(R[order[0]].length[i])}, about ${pct(order[0])}% longer than the optimum of ${fmt(opt)}. Press <b>Play</b> to start the search.`;
  }
  const lead = order[0], second = order[1];
  const ahead = ((R[second].length[i] - R[lead].length[i]) / R[second].length[i] * 100).toFixed(0);
  let s = i === LAST
    ? `Finished. ${tag(lead)} wins with a tour of ${fmt(R[lead].length[i])}, ${pct(lead)}% above the optimum and ${ahead}% shorter than ${tag(second)}.`
    : `${tag(lead)} leads with ${fmt(R[lead].length[i])} (${pct(lead)}% above the optimum), ${ahead}% shorter than ${tag(second)} in second place.`;

  if (e > 1500) {
    const stuck = ALGOS.filter((a) => D.evals[lastImprovement(a, i)] < e / 5);
    if (stuck.length) s += ` ${list(stuck.map(tag))} ${stuck.length > 1 ? "have" : "has"} not improved since early in the search.`;
    const collapsed = ALGOS.filter((a) => R[a].diversity[i] < 0.05);
    if (collapsed.length) s += ` In ${list(collapsed.map(tag))}, all 30 tours are now almost identical, so the search has nowhere new to go.`;
  }
  return s;
}

/* ---------- line charts ---------- */
const M = { l: 60, r: 16, t: 10, b: 24 };

function lineChart(el, opts) {
  const canvas = el.querySelector("canvas"), tip = el.querySelector(".tip");
  const chart = { el, canvas, tip, opts };
  canvas.addEventListener("mousemove", (ev) => { state.hover = { chart, x: ev.clientX - canvas.getBoundingClientRect().left }; render(); });
  canvas.addEventListener("mouseleave", () => { state.hover = null; render(); });
  canvas.addEventListener("click", (ev) => {
    const f = chart.xToFrame?.(ev.clientX - canvas.getBoundingClientRect().left);
    if (f != null) { pause(); setFrame(f); }
  });
  return chart;
}

function drawLines(chart) {
  const { ctx, w, h } = fit(chart.canvas);
  ctx.clearRect(0, 0, w, h);
  const { series, yMin, yMax, ref, refLabel, yFmt } = chart.opts();
  const pw = w - M.l - M.r, ph = h - M.t - M.b;
  const lx0 = Math.log(D.evals[0]), lx1 = Math.log(D.evals[LAST]);
  const X = (f) => M.l + ((Math.log(evalAt(f)) - lx0) / (lx1 - lx0)) * pw;
  const Y = (v) => M.t + (1 - (v - yMin) / (yMax - yMin)) * ph;
  chart.xToFrame = (px) => frameOfEval(Math.exp(lx0 + Math.min(1, Math.max(0, (px - M.l) / pw)) * (lx1 - lx0)));

  // gridlines at round numbers
  ctx.font = "11px 'Source Code Pro', monospace"; ctx.fillStyle = C.axis; ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  const raw = (yMax - yMin) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  for (let v = Math.ceil(yMin / step) * step; v <= yMax + 1e-9; v += step) {
    const y = Math.round(Y(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(w - M.r, y); ctx.stroke();
    ctx.fillText(yFmt(v), M.l - 10, y);
  }
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  [100, 1000, 10000, D.maxFE].forEach((e) => ctx.fillText(short(e), X(frameOfEval(e)), h - M.b + 8));

  if (ref != null) {
    const y = Y(ref);
    ctx.setLineDash([2, 4]); ctx.strokeStyle = C.axis;
    ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(w - M.r, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = "right"; ctx.textBaseline = "bottom"; ctx.fillStyle = C.text2;
    ctx.fillText(refLabel, w - M.r, y - 4);
  }

  // series up to the playhead
  const f = state.frame, i = Math.floor(f), t = f - i;
  ALGOS.forEach((a) => {
    const v = series[a];
    ctx.strokeStyle = COLOR[a]; ctx.lineWidth = 2; ctx.lineJoin = "round";
    ctx.beginPath();
    for (let k = 0; k <= i; k++) (k ? ctx.lineTo(X(k), Y(v[k])) : ctx.moveTo(X(k), Y(v[k])));
    let end = v[i];
    if (i < LAST && t > 0) { end = v[i] + (v[i + 1] - v[i]) * t; ctx.lineTo(X(f), Y(end)); }
    ctx.stroke();
    ctx.fillStyle = COLOR[a]; ctx.strokeStyle = C.surface; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(X(f), Y(end), 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });

  // hover: crosshair + tooltip with every algorithm's value
  const tip = chart.tip;
  if (state.hover?.chart === chart) {
    const hf = Math.max(0, Math.min(Math.round(chart.xToFrame(state.hover.x)), i));
    const x = X(hf);
    ctx.strokeStyle = C.axis; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, h - M.b); ctx.stroke();
    tip.innerHTML = `<div class="h">after ${fmt(D.evals[hf])} evaluations</div>` +
      [...ALGOS].sort((p, q) => series[p][hf] - series[q][hf])
        .map((a) => `<div class="row"><i style="background:${COLOR[a]}"></i><span>${a}</span><b>${yFmt(series[a][hf], true)}</b></div>`).join("");
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = (x + 16 + tw > w ? x - tw - 16 : x + 16) + "px";
    tip.style.top = M.t + 6 + "px";
  } else tip.hidden = true;
}

const conv = lineChart($("#conv"), () => {
  const R = inst().runs, opt = inst().optimum;
  return {
    series: Object.fromEntries(ALGOS.map((a) => [a, R[a].length])),
    yMin: opt * 0.8, yMax: Math.max(...ALGOS.map((a) => R[a].length[0])) * 1.04,
    ref: opt, refLabel: `best possible tour: ${fmt(opt)}`, yFmt: (v) => fmt(v),
  };
});
const divc = lineChart($("#div"), () => ({
  series: Object.fromEntries(ALGOS.map((a) => [a, inst().runs[a].diversity])),
  yMin: 0, yMax: 1, ref: null, yFmt: (v, exact) => (exact ? v.toFixed(3) : v.toFixed(2)),
}));


/* ---------- population map ---------- */
ALGOS.forEach((a, n) => {
  const b = document.createElement("button");
  b.type = "button"; b.style.setProperty("--c", cssVar(a, n));
  b.innerHTML = `<i></i>${a}`;
  b.title = `Show or hide ${a}`;
  b.onclick = () => { state.hidden.has(a) ? state.hidden.delete(a) : state.hidden.add(a); b.classList.toggle("off"); render(); };
  $("#pop-legend").appendChild(b);
});

function drawPopulation(i) {
  const { ctx, w, h } = fit($("#pop canvas"));
  ctx.clearRect(0, 0, w, h);
  const s = Math.min(w, h) / 2 - 14, cx = w / 2, cy = h / 2;
  const P = ([x, y]) => [cx + x * s, cy - y * s];

  ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, s, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy); ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s); ctx.stroke();

  const visible = ALGOS.filter((a) => !state.hidden.has(a));
  visible.forEach((a) => {
    const pop = inst().runs[a].population;
    ctx.strokeStyle = COLOR[a]; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let k = 0; k <= i; k++) {
      const p = pop[k];
      const [x, y] = P([p.reduce((u, q) => u + q[0], 0) / p.length, p.reduce((u, q) => u + q[1], 0) / p.length]);
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
  visible.forEach((a) => {
    ctx.fillStyle = COLOR[a]; ctx.strokeStyle = C.surface; ctx.lineWidth = 1.5;
    for (const q of inst().runs[a].population[i]) {
      const [x, y] = P(q);
      ctx.beginPath(); ctx.arc(x, y, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  });
}

/* ---------- playback ---------- */
function render() {
  const i = idx();
  $("#evals").textContent = fmt(evalAt(state.frame));
  const scrub = $("#scrub");
  scrub.value = state.frame;
  scrub.style.setProperty("--p", (state.frame / LAST) * 100 + "%");
  $("#caption").innerHTML = narrate(i);
  updateCards(i);
  drawLines(conv);
  drawLines(divc);
  drawPopulation(i);
}

function setFrame(f) { state.frame = Math.max(0, Math.min(LAST, f)); render(); }
function setInstance(name) {
  state.inst = name;
  instBox.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.name === name));
  render();
}

let last = null;
function tick(ts) {
  if (!state.playing) { last = null; return; }
  if (last != null) state.frame += ((ts - last) / 1000) * FPS * state.speed;
  last = ts;
  if (state.frame >= LAST) { state.frame = LAST; pause(); $("#play").textContent = "Replay"; render(); return; }
  render();
  requestAnimationFrame(tick);
}
function play() {
  if (state.frame >= LAST) state.frame = 0;
  state.playing = true; $("#play").textContent = "Pause";
  requestAnimationFrame(tick);
}
function pause() { state.playing = false; $("#play").textContent = state.frame >= LAST ? "Replay" : "Play"; }

/* ---------- intro ---------- */
function openIntro() { pause(); $("#intro").hidden = false; $("#start").focus(); }
function closeIntro() {
  $("#intro").hidden = true;
  try { localStorage.setItem("tsp-race-intro", "seen"); } catch {}
}
$("#start").onclick = () => { closeIntro(); setFrame(0); play(); };
$("#help").onclick = openIntro;
$("#intro").addEventListener("click", (e) => { if (e.target.id === "intro") closeIntro(); });

/* ---------- controls ---------- */
$("#play").onclick = () => (state.playing ? pause() : play());
$("#restart").onclick = () => { setFrame(0); play(); };
$("#scrub").addEventListener("input", (e) => { pause(); setFrame(+e.target.value); });
document.querySelectorAll(".speeds button").forEach((b) => {
  b.onclick = () => {
    state.speed = +b.dataset.speed;
    document.querySelectorAll(".speeds button").forEach((x) => x.classList.toggle("on", x === b));
  };
});
document.addEventListener("keydown", (e) => {
  if (!$("#intro").hidden) { if (e.key === "Escape") closeIntro(); return; }
  if (e.target.tagName === "INPUT" && e.key !== " ") return;
  if (e.key === " ") { e.preventDefault(); state.playing ? pause() : play(); }
  else if (e.key === "ArrowRight") { pause(); setFrame(Math.floor(state.frame) + 1); }
  else if (e.key === "ArrowLeft") { pause(); setFrame(Math.ceil(state.frame) - 1); }
  else if (e.key === "r" || e.key === "R") { setFrame(0); play(); }
  else if (NAMES[+e.key - 1]) setInstance(NAMES[+e.key - 1]);
});

/* ---------- theme ---------- */
function setTheme(mode) {
  if (mode === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  $("#theme").textContent = mode === "dark" ? "Light" : "Dark";
  try { localStorage.setItem("tsp-race-theme", mode); } catch {}
  readTheme();
  render();
}
$("#theme").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
let savedTheme = "light";
try { savedTheme = localStorage.getItem("tsp-race-theme") || "light"; } catch {}
readTheme();
if (savedTheme === "dark") setTheme("dark");

new ResizeObserver(() => render()).observe(document.body);
setInstance(state.inst);
let seen = false;
try { seen = localStorage.getItem("tsp-race-intro") === "seen"; } catch {}
if (!seen) openIntro();
