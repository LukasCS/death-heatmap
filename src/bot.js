// Simulated playtesters.
//
// Each bot plans by trying a list of moves (keep running; jump in 0 to 30
// frames with a 3, 6, 11 or 18 frame hold; and, when a saw is in sight, wait
// then run or jump) through the real game rules for the next 50 frames. It
// picks the move that survives and, among jumps, the one that still survives
// when pressed up to 3 frames early or late or held 3 frames shorter or
// longer (aiming for the middle of the timing window), then the one that gets
// furthest. Bots only move right; they never test backtracking.
// Three things make it play like a person instead of a perfect solver:
//   1. Sight: hazards beyond `view` tiles ahead, or more than 7 tiles above or
//      below, are hidden from its plan (the screen shows the same area).
//   2. Timing error: when it decides to jump, the press lands
//      round(gauss * sigmaJump) frames off, and the hold is off by
//      round(gauss * sigmaHold) frames.
//   3. Saw timing error: it plans with saw positions read some frames early
//      or late (a slowly drifting error with spread sigmaSaw frames).
// These are models, not measurements of people. The README says so.

import { PHYS, TILE, step, clonePlayer, newPlayer } from './engine.js';
import { makeRng } from './rng.js';

export const PROFILES = {
  newcomer: { sigmaJump: 2.6, sigmaHold: 3.0, sigmaSaw: 7, view: 7 },
  regular: { sigmaJump: 1.6, sigmaHold: 2.0, sigmaSaw: 4, view: 9 },
  expert: { sigmaJump: 0.8, sigmaHold: 1.0, sigmaSaw: 2, view: 12 },
  perfect: { sigmaJump: 0, sigmaHold: 0, sigmaSaw: 0, view: 999 },
};

// 40 testers: 16 newcomers, 16 regulars, 8 experts.
export function population() {
  const list = [];
  for (let i = 0; i < 40; i++) {
    const profile = i < 16 ? 'newcomer' : i < 32 ? 'regular' : 'expert';
    list.push({ id: `bot${String(i).padStart(2, '0')}`, profile });
  }
  return list;
}

const H = 50; // planning horizon in frames
const LEAD = 4; // a jump planned within this many frames is committed now

function candidates() {
  const list = [{ wait: 0, jumpAt: -1, hold: 0 }];
  for (const jumpAt of [0, 2, 4, 6, 9, 12, 15, 18, 21, 24, 27, 30]) {
    for (const hold of [18, 11, 6, 3]) list.push({ wait: 0, jumpAt, hold });
  }
  return list;
}
const CANDS = candidates();
// Waiting only helps against moving saws, so these are tried only when a saw
// is in sight.
const WAITS = [];
for (const wait of [6, 14, 28]) {
  WAITS.push({ wait, jumpAt: -1, hold: 0 });
  for (const hold of [18, 11]) WAITS.push({ wait, jumpAt: wait, hold });
}

function inputAt(c, f) {
  const waiting = f < c.wait;
  const jump = c.jumpAt >= 0 && f >= c.jumpAt && f < c.jumpAt + c.hold;
  return { right: !waiting, left: false, jump };
}

function simulate(level, p, c, opts) {
  const q = clonePlayer(p);
  q.jumpHeld = false; // planning starts from a released button
  for (let f = 0; f < H; f++) {
    const ev = step(level, q, inputAt(c, f), opts);
    if (ev && ev.type === 'death') return { dead: true, f, x: q.x };
    if (ev && ev.type === 'finish') return { finish: true, f, x: q.x };
  }
  return { x: q.x, f: H };
}

// A death within the first 30 planned frames rules a move out. A death later
// than that can still be avoided by a later re-plan, so it is scored by the
// progress made before it.
function survives(r) {
  return r.finish || !r.dead || r.f >= 30;
}

// How many of 8 slightly mistimed versions of a move also survive. People
// aim for the middle of a timing window; this is how the bot does the same.
function robustness(level, p, c, opts) {
  let n = 0;
  const tries = [];
  for (const d of [-3, -2, -1, 1, 2, 3]) {
    if (c.jumpAt >= 0) tries.push({ ...c, jumpAt: c.jumpAt + d, wait: c.wait ? Math.max(0, c.wait + d) : 0 });
    else tries.push({ ...c, wait: c.wait + d });
  }
  if (c.jumpAt >= 0) {
    tries.push({ ...c, hold: Math.max(1, c.hold - 3) });
    tries.push({ ...c, hold: c.hold + 3 });
  } else {
    tries.push({ ...c, wait: c.wait + 5 }, { ...c, wait: Math.max(0, c.wait - 5) });
  }
  for (const t of tries) {
    if (t.jumpAt < 0 && c.jumpAt >= 0) continue; // cannot press before now
    if (t.wait < 0) continue;
    const r = simulate(level, p, t, opts);
    if (r.finish || !r.dead) n++;
  }
  return n;
}

export function choose(level, p, view, sawErr, debug) {
  const ptx = Math.floor((p.x + PHYS.playerW / 2) / TILE);
  const pty = Math.floor((p.y + PHYS.playerH / 2) / TILE);
  const hide = (tx, ty) => tx > ptx + view || tx < ptx - view || Math.abs(ty - pty) > 7;
  const noPit = level.h - 1 - pty > 7; // cannot see the bottom of the level
  const opts = { hide, noPit, noTimeout: true, sawFrame: (f) => f + sawErr };

  const run = simulate(level, p, CANDS[0], opts);
  if (run.finish || (!run.dead && run.x - p.x >= H * PHYS.runSpeed - 0.5)) return CANDS[0];
  // Danger more than 36 frames away: keep running and decide closer to it.
  if (run.dead && run.f >= 36) return CANDS[0];

  const sawInSight = level.saws.some((s) => {
    const reach = s.axis === 'x' ? s.range : 0;
    return s.tx + reach + 1 >= ptx && s.tx - reach <= ptx + view && Math.abs(s.ty - pty) <= 7;
  });

  let best = CANDS[0];
  let bestScore = -Infinity;
  let bestRobust = 0;
  const consider = (c) => {
    const r = c === CANDS[0] ? run : simulate(level, p, c, opts);
    let s;
    let rob = 0;
    if (r.finish) s = 1e9 - r.f;
    else if (!survives(r)) s = -1e9 + r.f;
    else if (r.dead) s = r.x; // late death: progress only
    else if (c.jumpAt < 0) s = r.x; // standing still needs no timing
    else {
      rob = robustness(level, p, c, opts);
      s = rob * 30 + r.x;
    }
    if (debug) debug.push([JSON.stringify(c), r.dead ? `dead@${r.f}` : 'ok', Math.round(r.x), Math.round(s)]);
    if (s > bestScore) {
      bestScore = s;
      best = c;
      bestRobust = rob;
    }
  };
  for (const c of CANDS) consider(c);
  // Waiting is the fallback when no move now is reasonably safe, and only
  // when a moving saw could make waiting worthwhile.
  if (sawInSight && (bestScore < 0 || (best.jumpAt >= 0 && bestRobust < 3))) {
    for (const c of WAITS) consider(c);
  }
  return best;
}

// Play one attempt. Returns { result: 'finish'|'death', cause, x, y, frame, trail }.
export function playAttempt(level, profileName, seed, { trailEvery = 0 } = {}) {
  const prof = PROFILES[profileName];
  const rng = makeRng(seed);
  const p = newPlayer(level);
  const trail = [];
  let plan = null; // committed input sequence
  let planFrame = 0;
  let sawErr = prof.sigmaSaw ? rng.gauss() * prof.sigmaSaw : 0;

  for (;;) {
    let input = { right: true, left: false, jump: false };
    if (!plan) {
      sawErr = 0.9 * sawErr + (prof.sigmaSaw ? rng.gauss() * prof.sigmaSaw * 0.44 : 0);
      const c = choose(level, p, prof.view, Math.round(sawErr));
      if (c.wait === 0 && c.jumpAt >= 0 && c.jumpAt <= LEAD) {
        const at = Math.max(0, c.jumpAt + Math.round(rng.gauss() * prof.sigmaJump));
        const hold = Math.max(1, c.hold + Math.round(rng.gauss() * prof.sigmaHold));
        plan = { wait: 0, jumpAt: at, hold, len: at + hold + 2 };
        planFrame = 0;
      } else if (c.wait > 0) {
        input.right = false;
      }
    }
    if (plan) {
      input = inputAt(plan, planFrame);
      planFrame++;
      if (planFrame >= plan.len) plan = null;
    }
    const ev = step(level, p, input);
    if (trailEvery && p.frame % trailEvery === 0) trail.push([Math.round(p.x), Math.round(p.y)]);
    if (ev) {
      return {
        result: ev.type,
        cause: ev.cause || null,
        x: Math.round(p.x + PHYS.playerW / 2),
        y: Math.round(p.y + PHYS.playerH / 2),
        frame: p.frame,
        trail,
      };
    }
  }
}
