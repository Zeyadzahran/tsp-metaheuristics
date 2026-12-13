// TSP Race: replays the recording in data.js (made by record_viz.py), drawn like a metro map.

const D = window.VIZ_DATA;
const YEARS = { ESO: 2025, RIME: 2023, EVO: 2023, FLA: 2023, CoatiOA: 2023 };
const FPS = 15;                        // recorded frames per second at 1x
const fmt = (x) => Math.round(x).toLocaleString("en-US");
const short = (e) => (e >= 1000 ? (e / 1000).toFixed(e >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(Math.round(e)));
const $ = (s) => document.querySelector(s);

if (!D) {
  $("#empty").hidden = false;
  throw new Error("data.js missing");
}

const ALGOS = D.algorithms;
const LAST = D.evals.length - 1;
const NAMES = Object.keys(D.instances);
const state = {
  inst: NAMES[1] || NAMES[0], frame: 0, playing: false, speed: 1,
  pinned: null, tab: "tour", hover: null, dragging: false,
};
const inst = () => D.instances[state.inst];
const idx = () => Math.min(LAST, Math.floor(state.frame + 1e-6));

/* ---------- theme: every color comes from style.css ---------- */
const COLOR = {}, C = {};
const cssVar = (n) => `var(--s${n + 1})`;
function readTheme() {
  const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
  ALGOS.forEach((a, n) => (COLOR[a] = v(`--s${n + 1}`)));
  Object.assign(C, {
    surface: v("--surface"), map: v("--map"), grid: v("--line-soft"), axis: v("--muted"),
    text: v("--text"), text2: v("--text-2"), ink: v("--ink"), station: v("--station"),
  });
}

/* ---------- helpers ---------- */
function fit(canvas) {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: r.width, h: r.height };
}
function frameOfEval(e) {                // frames are log-spaced in evaluations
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
const len = (a, i) => inst().runs[a].length[i];
const ranking = (i) => [...ALGOS].sort((x, y) => len(x, i) - len(y, i) || ALGOS.indexOf(x) - ALGOS.indexOf(y));
const gapPct = (a, i) => ((len(a, i) - inst().optimum) / inst().optimum) * 100;
function lastImprovement(a, i) {
  const L = inst().runs[a].length;
  let k = i;
  while (k > 0 && L[k - 1] === L[i]) k--;
  return k;
}
const shown = (i) => state.pinned || ranking(i)[0];

/* ---------- key moments, computed from the recording ---------- */
const momentCache = {};
function moments() {
  if (momentCache[state.inst]) return momentCache[state.inst];
  const R = inst().runs, out = [];
  const start = D.evals.findIndex((e) => e > D.popSize);

  // lead changes: keep the first and the last two
  const leads = [];
  let prev = null;
  for (let i = start; i <= LAST; i++) {
    const L = ranking(i)[0];
    if (L !== prev) { leads.push({ f: i, a: L, text: `${L} leads` }); prev = L; }
  }
  const keep = leads.length <= 3 ? leads : [leads[0], ...leads.slice(-2)];
  out.push(...keep);

  // one event per algorithm: it stops improving, or its population collapses
  ALGOS.forEach((a) => {
    const k = lastImprovement(a, LAST);
    if (D.evals[k] < D.maxFE / 2) { out.push({ f: k, a, text: `${a} stalls` }); return; }
    const c = R[a].diversity.findIndex((d) => d < 0.05);
    if (c > 0) out.push({ f: c, a, text: `${a} converges` });
  });

  const winner = ranking(LAST)[0];
  out.push({ f: LAST, a: winner, text: `Finish` });
  out.sort((p, q) => p.f - q.f);
  return (momentCache[state.inst] = out);
}

function renderMoments(i) {
  const box = $("#moments");
  const list = moments();
  if (box.dataset.inst !== state.inst) {
    box.dataset.inst = state.inst;
    box.innerHTML = "";
    list.forEach((m) => {
      const b = document.createElement("button");
      b.type = "button";
      b.style.setProperty("--c", cssVar(ALGOS.indexOf(m.a)));
      b.innerHTML = `<i></i>${m.text}<small>${short(D.evals[m.f])}</small>`;
      b.onclick = () => { pause(); setFrame(m.f); };
      box.appendChild(b);
    });
  }
  let now = -1;
  list.forEach((m, k) => { if (m.f <= i) now = k; });
  [...box.children].forEach((b, k) => {
    b.classList.toggle("passed", k <= now);
    b.classList.toggle("now", k === now);
  });
}

/* ---------- narration ---------- */
const tag = (a) => `<i class="tag" style="background:${COLOR[a]}"></i><b>${a}</b>`;
const list = (xs) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
function narrate(i) {
  const e = D.evals[i], opt = inst().optimum, R = inst().runs, order = ranking(i);
  if (e <= D.popSize) {
    return `All five algorithms start from the same ${D.popSize} random tours. The best of them is ${fmt(len(order[0], i))}, ${gapPct(order[0], i).toFixed(0)}% longer than the best possible tour (${fmt(opt)}). Press <b>Play</b>.`;
  }
  const lead = order[0], second = order[1];
  const diff = ((len(second, i) - len(lead, i)) / len(second, i)) * 100;
  const ahead = diff < 1 ? diff.toFixed(1) : diff.toFixed(0);
  let s = i === LAST
    ? `Finish. ${tag(lead)} wins with ${fmt(len(lead, i))}, ${gapPct(lead, i).toFixed(0)}% above the optimum and ${ahead}% shorter than ${tag(second)}.`
    : `${tag(lead)} leads with ${fmt(len(lead, i))}, ${ahead}% shorter than ${tag(second)}.`;
  if (e > 1500) {
    const stuck = ALGOS.filter((a) => D.evals[lastImprovement(a, i)] < e / 5);
    if (stuck.length) s += ` ${list(stuck.map(tag))} ${stuck.length > 1 ? "have" : "has"} stopped improving.`;
    const same = ALGOS.filter((a) => R[a].diversity[i] < 0.05);
    if (same.length) s += ` In ${list(same.map(tag))} all 30 tours are now the same, so there is nothing new to try.`;
  }
  return s;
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
$("#foot-note").textContent =
  `One recorded run per algorithm (seed ${D.seed}). Statistics over 30 runs are in the project's results folder.`;

/* ---------- standings ---------- */
const rows = {};
ALGOS.forEach((a, n) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "row";
  b.style.setProperty("--c", cssVar(n));
  b.innerHTML = `
    <span class="pos"></span>
    <span class="badge">${a}</span>
    <span class="val"></span>
    <canvas></canvas>`;
  b.onclick = () => { state.pinned = state.pinned === a ? null : a; render(); };
  $("#rows").appendChild(b);
  rows[a] = { el: b, pos: b.querySelector(".pos"), val: b.querySelector(".val"), spark: b.querySelector("canvas") };
});

function drawSpark(a, i) {
  const { ctx, w, h } = fit(rows[a].spark);
  ctx.clearRect(0, 0, w, h);
  const L = inst().runs[a].length, top = L[0], bot = inst().optimum;
  const X = (k) => 2 + (k / LAST) * (w - 6), Y = (v) => 3 + (1 - (v - bot) / (top - bot)) * (h - 6);
  ctx.strokeStyle = COLOR[a]; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.beginPath();
  for (let k = 0; k <= i; k++) (k ? ctx.lineTo(X(k), Y(L[k])) : ctx.moveTo(X(k), Y(L[k])));
  ctx.stroke();
  station(ctx, X(i), Y(L[i]), 3, COLOR[a], 1.8);
}

function renderStandings(i) {
  const order = ranking(i), sh = shown(i);
  order.forEach((a, r) => {
    const row = rows[a];
    row.el.style.transform = `translateY(calc(var(--row) * ${r}))`;
    row.pos.textContent = i === 0 ? "=" : r + 1;
    row.val.innerHTML = `${fmt(len(a, i))} <em>+${gapPct(a, i).toFixed(0)}%</em>`;
    row.el.classList.toggle("on", a === sh && (i > 0 || state.pinned === a));
    row.el.classList.toggle("first", r === 0 && i > 0);
    drawSpark(a, i);
  });
}

/* ---------- drawing primitives (metro style) ---------- */
function station(ctx, x, y, r, ring, lw = 2) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = C.station; ctx.fill();
  ctx.lineWidth = lw; ctx.strokeStyle = ring; ctx.stroke();
}

function mapTransform(w, h, pad) {
  const pts = inst().cities;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s = Math.min((w - 2 * pad) / (x1 - x0 || 1), (h - 2 * pad) / (y1 - y0 || 1));
  const ox = (w - s * (x1 - x0)) / 2, oy = (h - s * (y1 - y0)) / 2;
  return ([x, y]) => [ox + (x - x0) * s, h - (oy + (y - y0) * s)];
}
const edgeKey = (a, b) => (a < b ? a * 1000 + b : b * 1000 + a);

/* ---------- stage: tour / population / diversity ---------- */
function drawTour(ctx, w, h, a, i, color = COLOR[a]) {
  const P = mapTransform(w, h, 34), pts = inst().cities.map(P);
  const tour = inst().runs[a].tour[i];
  const prev = i > 0 ? inst().runs[a].tour[i - 1] : tour;
  const old = new Set(prev.map((c, k) => edgeKey(c, prev[(k + 1) % prev.length])));
  const big = inst().cities.length < 80;

  // the line, with a casing so crossings stay readable
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const path = () => { ctx.beginPath(); tour.forEach((c, k) => (k ? ctx.lineTo(...pts[c]) : ctx.moveTo(...pts[c]))); ctx.closePath(); };
  path(); ctx.strokeStyle = C.map; ctx.lineWidth = big ? 9 : 7; ctx.stroke();
  path(); ctx.strokeStyle = color; ctx.lineWidth = big ? 5 : 3.6; ctx.stroke();

  // edges changed since the previous snapshot: "under construction"
  ctx.setLineDash([7, 6]); ctx.strokeStyle = C.ink; ctx.lineWidth = big ? 2.6 : 2.2;
  ctx.beginPath();
  tour.forEach((c, k) => {
    const d = tour[(k + 1) % tour.length];
    if (!old.has(edgeKey(c, d))) { ctx.moveTo(...pts[c]); ctx.lineTo(...pts[d]); }
  });
  ctx.stroke(); ctx.setLineDash([]);

  // stations; the first city of the tour is drawn as an interchange
  pts.forEach(([x, y]) => station(ctx, x, y, big ? 3.6 : 2.9, C.ink, big ? 1.8 : 1.5));
  const [sx, sy] = pts[tour[0]];
  station(ctx, sx, sy, big ? 6.5 : 5.5, C.ink, 2.6);
}

function drawPopulation(ctx, w, h, a, i) {
  const s = Math.min(w, h) / 2 - 30, cx = w / 2, cy = h / 2;
  const P = ([x, y]) => [cx + x * s, cy - y * s];
  ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, s, 0, Math.PI * 2); ctx.stroke();

  const order = [...ALGOS.filter((b) => b !== a), a];         // shown algorithm on top
  order.forEach((b) => {
    const pop = inst().runs[b].population, focus = b === a;
    ctx.globalAlpha = focus ? 1 : 0.28;
    // the group's path so far, drawn as a metro line
    ctx.strokeStyle = COLOR[b]; ctx.lineWidth = focus ? 3.5 : 2; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.beginPath();
    for (let k = 0; k <= i; k++) {
      const p = pop[k];
      const [x, y] = P([p.reduce((u, q) => u + q[0], 0) / p.length, p.reduce((u, q) => u + q[1], 0) / p.length]);
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = COLOR[b];
    for (const q of pop[i]) {
      const [x, y] = P(q);
      ctx.beginPath(); ctx.arc(x, y, focus ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
      if (focus) { ctx.lineWidth = 1.5; ctx.strokeStyle = C.station; ctx.stroke(); }
    }
  });
  ctx.globalAlpha = 1;
}

function stageNote(a, i) {
  if (state.tab === "tour") return "";
  if (state.tab === "population") return `${a}'s 30 tours. Close dots are similar tours; one dot means they are all the same.`;
  return "1 means the 30 tours are all different, 0 means they are all the same tour.";
}

function renderStage(i) {
  const a = shown(i), n = ALGOS.indexOf(a), tied = i === 0 && !state.pinned;
  const stage = document.querySelector(".stage");
  stage.style.setProperty("--c", cssVar(n));
  stage.classList.toggle("tied", tied);
  $("#stage-name").textContent = tied ? "All five, tied" : a;
  $("#stage-year").textContent = YEARS[a] || "";
  const f = $("#follow");
  f.className = state.pinned ? "pill" : "pill live";
  f.textContent = state.pinned ? "Follow the leader" : "Following the leader";
  f.disabled = !state.pinned;

  const k = lastImprovement(a, i);
  $("#st-len").textContent = fmt(len(a, i));
  $("#st-gap").textContent = `+${gapPct(a, i).toFixed(1)}%`;
  $("#st-since").textContent = i === 0 ? "start" : k === i ? "now" : `${short(D.evals[k])} evals`;
  $("#st-div").textContent = inst().runs[a].diversity[i].toFixed(2);
  $("#stage-note").innerHTML = stageNote(a, i);

  const canvas = $("#stage-canvas");
  if (state.tab === "diversity") { drawLines(stageChart, i); return; }
  stageChart.tip.hidden = true;
  const { ctx, w, h } = fit(canvas);
  ctx.clearRect(0, 0, w, h);
  if (state.tab === "tour") drawTour(ctx, w, h, a, i, tied ? C.text2 : COLOR[a]);
  else drawPopulation(ctx, w, h, a, i);
}

/* ---------- line charts ---------- */
const M = { l: 62, r: 18, t: 26, b: 26 };
function makeChart(canvas, tip, opts, seekable) {
  const chart = { canvas, tip, opts };
  const xAt = (ev) => ev.clientX - canvas.getBoundingClientRect().left;
  const seek = (ev) => { const f = chart.xToFrame?.(xAt(ev)); if (f != null) setFrame(f); };
  canvas.addEventListener("pointerdown", (ev) => {
    if (!seekable) return;
    pause(); state.dragging = true; canvas.setPointerCapture(ev.pointerId); seek(ev);
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (state.dragging && seekable) { seek(ev); return; }
    state.hover = { chart, x: xAt(ev) }; render(true);
  });
  canvas.addEventListener("pointerup", () => { state.dragging = false; });
  canvas.addEventListener("pointerleave", () => { state.hover = null; render(true); });
  return chart;
}

function drawLines(chart, i) {
  const { ctx, w, h } = fit(chart.canvas);
  ctx.clearRect(0, 0, w, h);
  const { series, yMin, yMax, ref, refLabel, yFmt, focus, playhead } = chart.opts();
  const pw = w - M.l - M.r, ph = h - M.t - M.b;
  const lx0 = Math.log(D.evals[0]), lx1 = Math.log(D.evals[LAST]);
  const X = (f) => M.l + ((Math.log(evalAt(f)) - lx0) / (lx1 - lx0)) * pw;
  const Y = (v) => M.t + (1 - (v - yMin) / (yMax - yMin)) * ph;
  chart.xToFrame = (px) => frameOfEval(Math.exp(lx0 + Math.min(1, Math.max(0, (px - M.l) / pw)) * (lx1 - lx0)));

  // round-number gridlines, recessive
  ctx.font = "600 11px 'Source Code Pro', monospace"; ctx.fillStyle = C.axis; ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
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
    ctx.setLineDash([2, 5]); ctx.strokeStyle = C.axis;
    ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(w - M.r, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = "right"; ctx.textBaseline = "bottom"; ctx.fillStyle = C.text2;
    ctx.fillText(refLabel, w - M.r, y - 5);
  }

  // key-moment ticks along the top
  if (playhead) {
    ctx.setLineDash([2, 4]); ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    moments().forEach((m) => { const x = X(m.f); ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, h - M.b); ctx.stroke(); });
    ctx.setLineDash([]);
  }

  // the lines; the stage algorithm drawn last and thicker
  const f = state.frame, fi = Math.floor(f), t = f - fi;
  const order = [...ALGOS.filter((a) => a !== focus), ...(focus ? [focus] : [])];
  order.forEach((a) => {
    const v = series[a], hi = !focus || a === focus;
    ctx.globalAlpha = hi ? 1 : 0.55;
    ctx.strokeStyle = COLOR[a]; ctx.lineWidth = a === focus ? 4 : 2.6; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.beginPath();
    for (let k = 0; k <= fi; k++) (k ? ctx.lineTo(X(k), Y(v[k])) : ctx.moveTo(X(k), Y(v[k])));
    let end = v[fi];
    if (fi < LAST && t > 0) { end = v[fi] + (v[fi + 1] - v[fi]) * t; ctx.lineTo(X(f), Y(end)); }
    ctx.stroke();
    ctx.globalAlpha = 1;
    station(ctx, X(f), Y(end), a === focus ? 5.5 : 4, COLOR[a], a === focus ? 3 : 2.2);
  });

  if (playhead) {
    // the moments as stations on a line across the top; the travelled part is solid
    const ry = 9, x = X(f);
    ctx.lineCap = "round";
    ctx.strokeStyle = C.grid; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(M.l, ry); ctx.lineTo(w - M.r, ry); ctx.stroke();
    ctx.strokeStyle = C.ink;
    ctx.beginPath(); ctx.moveTo(M.l, ry); ctx.lineTo(x, ry); ctx.stroke();
    moments().forEach((m) => station(ctx, X(m.f), ry, 5, m.f <= f ? COLOR[m.a] : C.axis, 2.5));
    ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, ry); ctx.lineTo(x, h - M.b); ctx.stroke();
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(x, ry, 5.5, 0, Math.PI * 2); ctx.fill();
  }

  // hover tooltip
  const tip = chart.tip;
  if (state.hover?.chart === chart && !state.dragging) {
    const hf = Math.max(0, Math.min(Math.round(chart.xToFrame(state.hover.x)), fi));
    const x = X(hf);
    ctx.strokeStyle = C.axis; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, h - M.b); ctx.stroke(); ctx.setLineDash([]);
    tip.innerHTML = `<div class="h">after ${fmt(D.evals[hf])} evaluations</div>` +
      [...ALGOS].sort((p, q) => series[p][hf] - series[q][hf])
        .map((a) => `<div class="row-t"><i style="background:${COLOR[a]}"></i><span>${a}</span><b>${yFmt(series[a][hf], true)}</b></div>`).join("");
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = (x + 16 + tw > w ? x - tw - 16 : x + 16) + "px";
    tip.style.top = M.t + 6 + "px";
  } else tip.hidden = true;
}

const conv = makeChart($("#conv canvas"), $("#conv .tip"), () => {
  const R = inst().runs, opt = inst().optimum;
  return {
    series: Object.fromEntries(ALGOS.map((a) => [a, R[a].length])),
    yMin: opt * 0.8, yMax: Math.max(...ALGOS.map((a) => R[a].length[0])) * 1.04,
    ref: opt, refLabel: `best possible tour ${fmt(opt)}`, yFmt: (v) => fmt(v),
    focus: shown(idx()), playhead: true,
  };
}, true);

const stageChart = makeChart($("#stage-canvas"), $("#stage-tip"), () => ({
  series: Object.fromEntries(ALGOS.map((a) => [a, inst().runs[a].diversity])),
  yMin: 0, yMax: 1, ref: null, yFmt: (v, exact) => (exact ? v.toFixed(3) : v.toFixed(2)),
  focus: shown(idx()), playhead: false,
}), false);

/* ---------- render + playback ---------- */
// Everything except the timeline chart only changes when the snapshot (or a setting) changes,
// so during playback most frames redraw just the chart and the counter.
let lastKey = "", redraws = 0;
function render(force = false) {
  const i = idx();
  $("#evals").textContent = fmt(evalAt(state.frame));
  const key = [state.inst, i, state.tab, state.pinned, redraws].join("|");
  if (force || key !== lastKey) {
    lastKey = key;
    $("#caption").innerHTML = `<span>${narrate(i)}</span>`;
    renderStandings(i);
    renderStage(i);
    renderMoments(i);
  }
  drawLines(conv, i);
}
const redrawAll = () => { redraws++; render(); };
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
  if (state.frame >= LAST) { state.frame = LAST; pause(); render(); return; }
  render();
  requestAnimationFrame(tick);
}
function play() {
  if (state.frame >= LAST) state.frame = 0;
  state.playing = true; $("#play").textContent = "Pause";
  requestAnimationFrame(tick);
}
function pause() { state.playing = false; $("#play").textContent = state.frame >= LAST ? "Replay" : "Play"; }

/* ---------- controls ---------- */
$("#play").onclick = () => (state.playing ? pause() : play());
$("#restart").onclick = () => { setFrame(0); play(); };
$("#follow").onclick = () => { state.pinned = null; render(); };
document.querySelectorAll(".speeds button").forEach((b) => {
  b.onclick = () => {
    state.speed = +b.dataset.speed;
    document.querySelectorAll(".speeds button").forEach((x) => x.classList.toggle("on", x === b));
  };
});
document.querySelectorAll(".tabs button").forEach((b) => {
  b.onclick = () => {
    state.tab = b.dataset.tab;
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
    render();
  };
});

function openIntro() { pause(); $("#intro").hidden = false; $("#start").focus(); }
function closeIntro() { $("#intro").hidden = true; try { localStorage.setItem("tsp-race-intro", "seen"); } catch {} }
$("#start").onclick = () => { closeIntro(); setFrame(0); play(); };
$("#help").onclick = openIntro;
$("#intro").addEventListener("click", (e) => { if (e.target.id === "intro") closeIntro(); });

document.addEventListener("keydown", (e) => {
  if (!$("#intro").hidden) { if (e.key === "Escape") closeIntro(); return; }
  if (e.key === " ") { e.preventDefault(); state.playing ? pause() : play(); }
  else if (e.key === "ArrowRight") { pause(); setFrame(Math.floor(state.frame) + 1); }
  else if (e.key === "ArrowLeft") { pause(); setFrame(Math.ceil(state.frame) - 1); }
  else if (e.key === "r" || e.key === "R") { setFrame(0); play(); }
  else if (NAMES[+e.key - 1]) setInstance(NAMES[+e.key - 1]);
});

function setTheme(mode) {
  if (mode === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  $("#theme").textContent = mode === "dark" ? "Light" : "Dark";
  try { localStorage.setItem("tsp-race-theme", mode); } catch {}
  readTheme();
  redrawAll();
}
$("#theme").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");

/* ---------- start ---------- */
readTheme();
let saved = "light";
try { saved = localStorage.getItem("tsp-race-theme") || "light"; } catch {}
if (saved === "dark") { document.documentElement.dataset.theme = "dark"; $("#theme").textContent = "Light"; readTheme(); }
new ResizeObserver(() => redrawAll()).observe(document.body);
setInstance(state.inst);
let seen = false;
try { seen = localStorage.getItem("tsp-race-intro") === "seen"; } catch {}
if (!seen) openIntro();
