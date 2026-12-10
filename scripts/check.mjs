// Headless check: node scripts/check.mjs
// Verifies the levels, the bots, the telemetry files, the heatmaps, the
// README numbers, the static pages, and the browser game code (run against a
// small stand-in for the browser, since no browser is needed for this).

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { LEVELS, SHIPPED } from '../src/levels.js';
import { parseLevel, TILE } from '../src/engine.js';
import { playAttempt, population } from '../src/bot.js';
import { hashSeed } from '../src/rng.js';
import { PX_PER_TILE } from '../src/heat.js';
import { makeServer } from '../tools/serve.mjs';
import { tableMarkdown } from '../tools/report.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
let passed = 0;
function ok(cond, msg) {
  if (cond) passed++;
  else {
    failed++;
    console.log(`FAIL ${msg}`);
  }
}

// 1. Levels
for (const def of LEVELS) {
  const lv = parseLevel(def);
  ok(lv.w > 20 && lv.h >= 15, `${def.id} v${def.version} size`);
}
for (const s of SHIPPED) ok(LEVELS.some((l) => l.id === s.id && l.version === s.version), `shipped ${s.id} v${s.version} exists`);
ok(new Set(SHIPPED.map((s) => s.id)).size === 5, 'five shipped levels');

// 2. Every version can be finished by a bot with no timing error and full sight.
for (const def of LEVELS) {
  const r = playAttempt(parseLevel(def), 'perfect', 1);
  ok(r.result === 'finish', `${def.id} v${def.version} finishable (got ${r.result} ${r.cause || ''})`);
}

// 3. Telemetry files exist, and the first bot's attempts replay exactly.
const files = readdirSync(join(ROOT, 'telemetry')).filter((f) => /^L\d-v\d\.json$/.test(f));
ok(files.length === LEVELS.length, `one telemetry file per level version (${files.length}/${LEVELS.length})`);
const bots = population();
for (const def of LEVELS) {
  const f = join(ROOT, 'telemetry', `${def.id}-v${def.version}.json`);
  if (!existsSync(f)) continue;
  const t = JSON.parse(readFileSync(f, 'utf8'));
  ok(t.attempts === 400, `${def.id} v${def.version} has 400 attempts`);
  ok(t.finishes + t.deaths.length === t.attempts, `${def.id} v${def.version} finishes + deaths = attempts`);
  const lv = parseLevel(def);
  for (const bot of [bots[0], bots[20], bots[39]]) {
    for (let a = 0; a < 2; a++) {
      const r = playAttempt(lv, bot.profile, hashSeed(def.id, def.version, bot.id, a));
      const rec = t.deaths.find((d) => d.bot === bot.id && d.attempt === a);
      if (r.result === 'finish') ok(!rec, `${def.id} v${def.version} ${bot.id}#${a} replays as finish`);
      else ok(rec && rec.x === r.x && rec.y === r.y && rec.cause === r.cause, `${def.id} v${def.version} ${bot.id}#${a} replays same death`);
    }
  }
  // 4. Heatmap picture exists with the level's size.
  const png = join(ROOT, 'heatmaps', `${def.id}-v${def.version}.png`);
  ok(existsSync(png), `heatmap ${def.id} v${def.version} exists`);
  if (existsSync(png)) {
    const b = readFileSync(png);
    ok(b.readUInt32BE(16) === lv.w * PX_PER_TILE && b.readUInt32BE(20) === lv.h * PX_PER_TILE, `heatmap ${def.id} v${def.version} size`);
  }
  ok(t.width === lv.w * TILE, `${def.id} v${def.version} telemetry matches current level width`);
}

// 5. README and design document tables match the telemetry summary.
const table = tableMarkdown();
for (const doc of ['README.md', 'docs/DESIGN.md']) {
  const text = readFileSync(join(ROOT, doc), 'utf8');
  ok(text.includes(table), `${doc} results table is up to date (run node tools/report.mjs)`);
}

// 6. Pages and modules are served.
const server = makeServer();
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;
for (const path of ['', 'heatmap.html', 'src/game.js', 'src/levels.js', 'telemetry/summary.json', 'heatmaps/L1-v1.png']) {
  const r = await fetch(base + path);
  ok(r.status === 200, `GET /${path} -> ${r.status}`);
}
server.close();

// 7. Browser game code against a stand-in browser.
const listeners = {};
const store = new Map();
const el = () => ({
  textContent: '',
  innerHTML: '',
  value: '',
  appendChild() {},
  addEventListener() {},
  blur() {},
  set label(v) {},
});
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ data: new Uint8ClampedArray(4) })), set: (t, k, v) => ((t[k] = v), true) });
const elements = { game: { ...el(), getContext: () => ctx2d, width: 0, height: 0 } };
globalThis.document = {
  getElementById: (id) => (elements[id] ||= el()),
  createElement: () => ({ ...el(), getContext: () => ctx2d }),
};
globalThis.window = globalThis;
globalThis.addEventListener = (type, fn) => ((listeners[type] ||= []).push(fn));
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
globalThis.requestAnimationFrame = () => 0;
globalThis.fetch = async () => ({ ok: false });
const key = (type, code) => listeners[type].forEach((fn) => fn({ code, key: code, preventDefault() {} }));
await import(pathToFileURL(join(ROOT, 'src/game.js')).href);
const g = globalThis.__deathHeatmap;
ok(g && g.state.def.id === SHIPPED[0].id, 'game loads the first shipped level');
key('keydown', 'ArrowRight');
const x0 = g.state.player.x;
for (let i = 0; i < 30; i++) g.step();
ok(g.state.player.x > x0 + 50, 'holding right moves the player');
// Walk into the first spike of First Steps: a death is recorded and saved.
for (let i = 0; i < 200 && g.state.deaths === 0; i++) g.step();
ok(g.state.deaths === 1, 'walking into the spike kills the player');
const saved = JSON.parse(store.get(`death-heatmap:${g.state.def.id}-v${g.state.def.version}`) || '[]');
ok(saved.length === 1 && saved[0].cause === 'spike', 'the death is saved with its cause');
key('keyup', 'ArrowRight');

console.log(`${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
