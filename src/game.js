// Browser game: draws the level, reads the keyboard, runs src/engine.js at a
// fixed 60 steps per second, records your deaths, and can lay the playtest
// heatmap over the level.

import { LEVELS, SHIPPED } from './levels.js';
import { TILE, PHYS, parseLevel, newPlayer, step, sawPos } from './engine.js';
import { deathDensity, PX_PER_TILE } from './heat.js';

const SCALE = 2; // screen pixels per world unit
const VIEW_W = 30 * TILE;
const VIEW_H = 15 * TILE;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W * SCALE;
canvas.height = VIEW_H * SCALE;

const ui = {
  select: document.getElementById('level'),
  deaths: document.getElementById('deaths'),
  status: document.getElementById('status'),
  heatBtn: document.getElementById('heat'),
  exportBtn: document.getElementById('export'),
};

const keys = new Set();
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', ' ', 'Space'].includes(e.key)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyR') restart();
  if (e.code === 'KeyH') toggleHeat();
  if (e.code === 'Enter' && state.done) nextLevel();
});
addEventListener('keyup', (e) => keys.delete(e.code));

const state = {
  def: null,
  level: null,
  player: null,
  deaths: 0,
  done: false,
  flash: 0,
  showHeat: false,
  heat: null, // offscreen canvas with the overlay
  lastDeath: null,
};

function storeKey(def) {
  return `death-heatmap:${def.id}-v${def.version}`;
}
function myDeaths(def) {
  try {
    return JSON.parse(localStorage.getItem(storeKey(def)) || '[]');
  } catch {
    return [];
  }
}
function saveDeath(def, d) {
  const list = myDeaths(def);
  list.push(d);
  localStorage.setItem(storeKey(def), JSON.stringify(list));
}

function fillSelect() {
  ui.select.innerHTML = '';
  SHIPPED.forEach((s, i) => {
    const def = LEVELS.find((l) => l.id === s.id && l.version === s.version);
    const o = document.createElement('option');
    o.value = `${s.id}:${s.version}`;
    o.textContent = `${i + 1}. ${def.name}`;
    ui.select.appendChild(o);
  });
  const older = document.createElement('optgroup');
  older.label = 'Every tested version';
  for (const def of LEVELS) {
    const o = document.createElement('option');
    o.value = `${def.id}:${def.version}`;
    o.textContent = `${def.name} (${def.id} v${def.version})`;
    older.appendChild(o);
  }
  ui.select.appendChild(older);
  ui.select.addEventListener('change', () => {
    const [id, v] = ui.select.value.split(':');
    load(id, +v);
    ui.select.blur();
  });
}

function load(id, version) {
  state.def = LEVELS.find((l) => l.id === id && l.version === version);
  state.level = parseLevel(state.def);
  state.deaths = 0;
  state.heat = null;
  ui.select.value = `${id}:${version}`;
  restart();
  if (state.showHeat) buildHeat();
}

function restart() {
  state.player = newPlayer(state.level);
  state.done = false;
  updateUi();
}

function nextLevel() {
  const i = SHIPPED.findIndex((s) => s.id === state.def.id && s.version === state.def.version);
  const n = SHIPPED[(i + 1) % SHIPPED.length];
  load(n.id, n.version);
}

async function buildHeat() {
  const def = state.def;
  let bot = [];
  try {
    const r = await fetch(`telemetry/${def.id}-v${def.version}.json`);
    if (r.ok) bot = (await r.json()).deaths;
  } catch {
    // no telemetry file next to the page: show only your own deaths
  }
  if (def !== state.def) return;
  const deaths = bot.concat(myDeaths(def));
  const dens = deathDensity(state.level, deaths);
  const c = document.createElement('canvas');
  c.width = dens.w;
  c.height = dens.h;
  const img = c.getContext('2d').createImageData(dens.w, dens.h);
  for (let i = 0; i < dens.d.length; i++) {
    const t = Math.min(1, dens.d[i] / (dens.max || 1));
    if (t < 0.03) continue;
    img.data[i * 4] = 255;
    img.data[i * 4 + 1] = Math.round(200 * (1 - t));
    img.data[i * 4 + 2] = 40;
    img.data[i * 4 + 3] = Math.round(220 * Math.min(1, 0.2 + t));
  }
  c.getContext('2d').putImageData(img, 0, 0);
  state.heat = { canvas: c, bot: bot.length, mine: deaths.length - bot.length };
  updateUi();
}

function toggleHeat() {
  state.showHeat = !state.showHeat;
  ui.heatBtn.textContent = state.showHeat ? 'Hide heatmap (H)' : 'Show heatmap (H)';
  if (state.showHeat && !state.heat) buildHeat();
  updateUi();
}

function updateUi() {
  ui.deaths.textContent = `Deaths this session: ${state.deaths}. Saved deaths on this level: ${myDeaths(state.def).length}.`;
  let s = state.done ? 'Finished. Press Enter for the next level.' : '';
  if (state.showHeat && state.heat) {
    s += ` Heatmap: ${state.heat.bot} bot deaths and ${state.heat.mine} of yours.`;
  }
  ui.status.textContent = s.trim();
}

function exportDeaths() {
  const out = {};
  for (const def of LEVELS) {
    const d = myDeaths(def);
    if (d.length) out[`${def.id}-v${def.version}`] = d;
  }
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'my-deaths.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

function tick() {
  if (state.done) return;
  const input = {
    left: keys.has('ArrowLeft') || keys.has('KeyA'),
    right: keys.has('ArrowRight') || keys.has('KeyD'),
    jump: keys.has('Space') || keys.has('ArrowUp') || keys.has('KeyW'),
  };
  const p = state.player;
  const ev = step(state.level, p, input, { noTimeout: true });
  if (!ev) return;
  if (ev.type === 'finish') {
    state.done = true;
    updateUi();
    return;
  }
  const d = {
    cause: ev.cause,
    x: Math.round(p.x + PHYS.playerW / 2),
    y: Math.round(p.y + PHYS.playerH / 2),
    frame: p.frame,
    at: new Date().toISOString(),
  };
  saveDeath(state.def, d);
  state.lastDeath = d;
  state.deaths++;
  state.flash = 12;
  if (state.showHeat) buildHeat();
  restart();
}

// ---- drawing ----

function draw() {
  const lv = state.level;
  const p = state.player;
  const camX = Math.max(0, Math.min(lv.w * TILE - VIEW_W, p.x - VIEW_W * 0.4));
  const camY = Math.max(0, Math.min(lv.h * TILE - VIEW_H, p.y - VIEW_H * 0.5));
  ctx.setTransform(SCALE, 0, 0, SCALE, -camX * SCALE, -camY * SCALE);
  ctx.fillStyle = '#161a26';
  ctx.fillRect(camX, camY, VIEW_W, VIEW_H);

  const tx0 = Math.floor(camX / TILE);
  const tx1 = Math.ceil((camX + VIEW_W) / TILE);
  const ty0 = Math.floor(camY / TILE);
  const ty1 = Math.ceil((camY + VIEW_H) / TILE);
  for (let ty = ty0; ty < ty1 && ty < lv.h; ty++) {
    for (let tx = tx0; tx < tx1 && tx < lv.w; tx++) {
      const c = lv.tiles[ty][tx];
      const x = tx * TILE;
      const y = ty * TILE;
      if (c === '#') {
        ctx.fillStyle = '#545a68';
        ctx.fillRect(x, y, TILE, TILE);
        ctx.fillStyle = '#787f8c';
        ctx.fillRect(x, y, TILE, 2);
      } else if (c === '^' || c === 'v') {
        ctx.fillStyle = '#e6e6f0';
        ctx.beginPath();
        for (let k = 0; k < 2; k++) {
          const bx = x + k * 8;
          if (c === '^') {
            ctx.moveTo(bx, y + TILE);
            ctx.lineTo(bx + 4, y + 7);
            ctx.lineTo(bx + 8, y + TILE);
          } else {
            ctx.moveTo(bx, y);
            ctx.lineTo(bx + 4, y + 9);
            ctx.lineTo(bx + 8, y);
          }
        }
        ctx.fill();
      }
    }
  }

  // saws
  for (const s of lv.saws) {
    const pos = sawPos(s, p.frame);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(p.frame * 0.3);
    ctx.fillStyle = '#c8c8d7';
    ctx.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const r = k % 2 ? pos.r - 2 : pos.r + 1;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.fill();
    ctx.fillStyle = '#6b6b7a';
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // finish flag
  const fx = lv.finish.tx * TILE;
  const fy = lv.finish.ty * TILE;
  ctx.fillStyle = '#d0d0d0';
  ctx.fillRect(fx + 3, fy - TILE, 2, 2 * TILE);
  ctx.fillStyle = '#f0dc5a';
  ctx.fillRect(fx + 5, fy - TILE, 9, 7);

  if (state.showHeat && state.heat) {
    ctx.imageSmoothingEnabled = true;
    const k = TILE / PX_PER_TILE;
    ctx.drawImage(state.heat.canvas, 0, 0, state.heat.canvas.width * k, state.heat.canvas.height * k);
  }

  // player
  ctx.fillStyle = state.done ? '#7be08f' : '#5fb8ff';
  ctx.fillRect(Math.round(p.x), Math.round(p.y), PHYS.playerW, PHYS.playerH);
  ctx.fillStyle = '#10131c';
  const look = p.vx < 0 ? 1 : 5;
  ctx.fillRect(Math.round(p.x) + look, Math.round(p.y) + 4, 2, 3);
  ctx.fillRect(Math.round(p.x) + look + 3, Math.round(p.y) + 4, 2, 3);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,60,60,${state.flash / 30})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    state.flash--;
  }
}

let acc = 0;
let last = performance.now();
function frame(now) {
  acc += Math.min(250, now - last);
  last = now;
  const dt = 1000 / 60;
  while (acc >= dt) {
    tick();
    acc -= dt;
  }
  draw();
  requestAnimationFrame(frame);
}

ui.heatBtn.addEventListener('click', () => {
  toggleHeat();
  ui.heatBtn.blur();
});
ui.exportBtn.addEventListener('click', exportDeaths);
fillSelect();
load(SHIPPED[0].id, SHIPPED[0].version);
requestAnimationFrame(frame);

// Exposed for the headless check script.
window.__deathHeatmap = { state, load, step: tick };
