// Runs the simulated playtest: 40 bots x 10 attempts on every level version,
// and writes telemetry/<level>-v<version>.json plus telemetry/summary.json.
//
//   node tools/playtest.mjs            all levels, both versions
//   node tools/playtest.mjs L3 1       one level version
//   node tools/playtest.mjs all 1      every level, version 1 only
//   node tools/playtest.mjs --attempts 2   fewer attempts per bot (quick look)

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { LEVELS } from '../src/levels.js';
import { parseLevel, TILE } from '../src/engine.js';
import { playAttempt, population } from '../src/bot.js';
import { hashSeed } from '../src/rng.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'telemetry');

export function runLevel(def, attemptsPerBot) {
  const level = parseLevel(def);
  const bots = population();
  const deaths = [];
  const finishes = [];
  const byProfile = {};
  for (const bot of bots) {
    const prof = (byProfile[bot.profile] ||= { attempts: 0, finishes: 0 });
    for (let a = 0; a < attemptsPerBot; a++) {
      const seed = hashSeed(def.id, def.version, bot.id, a);
      const r = playAttempt(level, bot.profile, seed);
      prof.attempts++;
      if (r.result === 'finish') {
        prof.finishes++;
        finishes.push(r.frame);
      } else {
        deaths.push({ bot: bot.id, profile: bot.profile, attempt: a, cause: r.cause, x: r.x, y: r.y, frame: r.frame });
      }
    }
  }
  const attempts = bots.length * attemptsPerBot;
  return {
    level: def.id,
    version: def.version,
    name: def.name,
    width: level.w * TILE,
    height: level.h * TILE,
    attempts,
    finishes: finishes.length,
    byProfile,
    finishFrames: finishes.sort((a, b) => a - b),
    deaths,
  };
}

// Group deaths into 3-tile-wide columns (and 3 tiles tall) and return the
// busiest spots, so the design notes can name a place, not a pixel.
export function hotSpots(t, top = 3) {
  const cells = new Map();
  for (const d of t.deaths) {
    const cx = Math.floor(d.x / TILE / 3);
    const cy = Math.floor(d.y / TILE / 3);
    const k = `${cx},${cy}`;
    const c = cells.get(k) || { tx0: cx * 3, tx1: cx * 3 + 2, ty0: cy * 3, ty1: cy * 3 + 2, deaths: 0, causes: {} };
    c.deaths++;
    c.causes[d.cause] = (c.causes[d.cause] || 0) + 1;
    cells.set(k, c);
  }
  return [...cells.values()].sort((a, b) => b.deaths - a.deaths).slice(0, top);
}

function summarize(files) {
  const rows = [];
  for (const f of files.sort()) {
    const t = JSON.parse(readFileSync(join(OUT, f), 'utf8'));
    const median = t.finishFrames.length ? t.finishFrames[Math.floor(t.finishFrames.length / 2)] : null;
    const causes = {};
    for (const d of t.deaths) causes[d.cause] = (causes[d.cause] || 0) + 1;
    rows.push({
      level: t.level,
      version: t.version,
      name: t.name,
      attempts: t.attempts,
      completion: +(t.finishes / t.attempts).toFixed(3),
      byProfile: Object.fromEntries(
        Object.entries(t.byProfile).map(([k, v]) => [k, +(v.finishes / v.attempts).toFixed(3)]),
      ),
      medianFinishSeconds: median === null ? null : +(median / 60).toFixed(1),
      causes,
      hotSpots: hotSpots(t),
    });
  }
  return rows;
}

if (isMainThread) {
  const args = process.argv.slice(2);
  let attemptsPerBot = 10;
  const ai = args.indexOf('--attempts');
  if (ai >= 0) {
    attemptsPerBot = +args[ai + 1];
    args.splice(ai, 2);
  }
  let jobs = LEVELS;
  if (args[0] && args[0] !== 'all') jobs = jobs.filter((l) => l.id === args[0]);
  if (args[1]) jobs = jobs.filter((l) => l.version === +args[1]);
  mkdirSync(OUT, { recursive: true });
  const queue = jobs.map((l) => [l.id, l.version]);
  const n = Math.min(queue.length, Math.max(1, cpus().length));
  const t0 = Date.now();
  let running = 0;
  await new Promise((resolve) => {
    const next = () => {
      if (!queue.length) {
        if (running === 0) resolve();
        return;
      }
      const [id, version] = queue.shift();
      running++;
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { id, version, attemptsPerBot } });
      w.on('message', (t) => {
        writeFileSync(join(OUT, `${id}-v${version}.json`), JSON.stringify(t));
        console.log(`${id} v${version}: ${t.finishes}/${t.attempts} finished, ${t.deaths.length} deaths`);
      });
      w.on('error', (e) => {
        console.error(e);
        process.exitCode = 1;
      });
      w.on('exit', () => {
        running--;
        next();
      });
    };
    for (let i = 0; i < n; i++) next();
  });
  const files = readdirSync(OUT).filter((f) => /^L\d-v\d\.json$/.test(f));
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summarize(files), null, 2) + '\n');
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else {
  const def = LEVELS.find((l) => l.id === workerData.id && l.version === workerData.version);
  parentPort.postMessage(runLevel(def, workerData.attemptsPerBot));
}
