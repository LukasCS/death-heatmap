// Shared game rules. The browser game and the headless playtest bots both
// run this file, so a death recorded by a bot happens under exactly the
// same physics a human player gets.

export const TILE = 16;
export const FPS = 60;

export const PHYS = {
  gravity: 0.5,
  maxFall: 8,
  runSpeed: 2.4,
  jumpSpeed: 7.4,
  jumpCut: 2.0, // releasing jump early caps upward speed at this value
  coyoteFrames: 4,
  bufferFrames: 4,
  playerW: 10,
  playerH: 14,
  stuckFrames: 900, // 15 s without new progress counts as stuck
  maxFrames: 3600, // 60 s per attempt
};

// Tile legend used in the level text files:
//   #  solid ground          ^  floor spikes        v  ceiling spikes
//   P  player start         F  finish flag         .  empty air
export function parseLevel(def) {
  const rows = def.map.map((r) => r.replace(/\s+$/, ''));
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const tiles = [];
  let start = null;
  let finish = null;
  for (let ty = 0; ty < h; ty++) {
    const row = [];
    for (let tx = 0; tx < w; tx++) {
      let c = rows[ty][tx] || '.';
      if (c === 'P') { start = { tx, ty }; c = '.'; }
      if (c === 'F') { finish = { tx, ty }; c = '.'; }
      row.push(c);
    }
    tiles.push(row);
  }
  if (!start) throw new Error(`${def.id}: no start tile P`);
  if (!finish) throw new Error(`${def.id}: no finish tile F`);
  return {
    id: def.id,
    version: def.version,
    name: def.name,
    w,
    h,
    tiles,
    saws: (def.saws || []).map((s) => ({ ...s })),
    start,
    finish,
  };
}

export function tileAt(level, tx, ty) {
  if (tx < 0 || tx >= level.w) return '#'; // side walls
  if (ty < 0) return '.';
  if (ty >= level.h) return '.';
  return level.tiles[ty][tx];
}

export function isSolid(level, tx, ty) {
  return tileAt(level, tx, ty) === '#';
}

// Saw blades swing along one axis: centre +/- range tiles, sine motion.
export function sawPos(saw, frame) {
  const off = Math.sin((2 * Math.PI * frame) / saw.period + (saw.phase || 0)) * saw.range * TILE;
  const cx = (saw.tx + 0.5) * TILE + (saw.axis === 'x' ? off : 0);
  const cy = (saw.ty + 0.5) * TILE + (saw.axis === 'y' ? off : 0);
  return { x: cx, y: cy, r: saw.r || 7 };
}

export function newPlayer(level) {
  return {
    x: level.start.tx * TILE + (TILE - PHYS.playerW) / 2,
    y: (level.start.ty + 1) * TILE - PHYS.playerH,
    vx: 0,
    vy: 0,
    onGround: false,
    coyote: 0,
    buffer: 0,
    jumpHeld: false,
    frame: 0,
    bestX: 0,
    lastProgress: 0,
  };
}

export function clonePlayer(p) {
  return { ...p };
}

function rectHitsTiles(level, x, y, w, h) {
  const x0 = Math.floor(x / TILE);
  const x1 = Math.floor((x + w - 0.001) / TILE);
  const y0 = Math.floor(y / TILE);
  const y1 = Math.floor((y + h - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (isSolid(level, tx, ty)) return true;
    }
  }
  return false;
}

// Spike hitboxes cover the pointed half of the tile, 2 units in from each side.
function spikeHit(level, p, hideFn) {
  const x0 = Math.floor(p.x / TILE);
  const x1 = Math.floor((p.x + PHYS.playerW - 0.001) / TILE);
  const y0 = Math.floor(p.y / TILE);
  const y1 = Math.floor((p.y + PHYS.playerH - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const c = tileAt(level, tx, ty);
      if (c !== '^' && c !== 'v') continue;
      if (hideFn && hideFn(tx, ty)) continue;
      const hx = tx * TILE + 2;
      const hw = TILE - 4;
      const hy = c === '^' ? ty * TILE + 8 : ty * TILE;
      const hh = 8;
      if (p.x < hx + hw && p.x + PHYS.playerW > hx && p.y < hy + hh && p.y + PHYS.playerH > hy) {
        return true;
      }
    }
  }
  return false;
}

function sawHit(level, p, frame, sawFrameFn, hideFn) {
  for (let i = 0; i < level.saws.length; i++) {
    const s = level.saws[i];
    const pos = sawPos(s, sawFrameFn ? sawFrameFn(frame) : frame);
    if (hideFn && hideFn(Math.floor(pos.x / TILE), Math.floor(pos.y / TILE))) continue;
    const nx = Math.max(p.x, Math.min(pos.x, p.x + PHYS.playerW));
    const ny = Math.max(p.y, Math.min(pos.y, p.y + PHYS.playerH));
    const dx = pos.x - nx;
    const dy = pos.y - ny;
    if (dx * dx + dy * dy < pos.r * pos.r) return true;
  }
  return false;
}

function reachedFinish(level, p) {
  const fx = level.finish.tx * TILE;
  const fy = level.finish.ty * TILE - TILE; // flag is two tiles tall
  return p.x < fx + TILE && p.x + PHYS.playerW > fx && p.y < fy + 2 * TILE && p.y + PHYS.playerH > fy;
}

// Advance one frame. input = { left, right, jump } (jump = button is down).
// Mutates p and returns null, or an event { type: 'death'|'finish', cause }.
// opts.hide(tx, ty) lets the bots plan with hazards they cannot see removed.
// opts.sawFrame(frame) lets the bots plan with a mis-estimated saw timing.
export function step(level, p, input, opts = {}) {
  const pressed = input.jump && !p.jumpHeld;
  p.jumpHeld = !!input.jump;
  if (pressed) p.buffer = PHYS.bufferFrames;
  else if (p.buffer > 0) p.buffer--;

  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  p.vx = dir * PHYS.runSpeed;

  if (p.onGround) p.coyote = PHYS.coyoteFrames;
  else if (p.coyote > 0) p.coyote--;

  if (p.buffer > 0 && p.coyote > 0) {
    p.vy = -PHYS.jumpSpeed;
    p.buffer = 0;
    p.coyote = 0;
    p.onGround = false;
  }
  if (!p.jumpHeld && p.vy < -PHYS.jumpCut) p.vy = -PHYS.jumpCut;

  p.vy = Math.min(p.vy + PHYS.gravity, PHYS.maxFall);

  // Horizontal move, then vertical move, each resolved against solid tiles.
  if (p.vx !== 0) {
    const nx = p.x + p.vx;
    if (!rectHitsTiles(level, nx, p.y, PHYS.playerW, PHYS.playerH)) {
      p.x = nx;
    } else if (p.vx > 0) {
      p.x = Math.floor((nx + PHYS.playerW) / TILE) * TILE - PHYS.playerW;
    } else {
      p.x = (Math.floor(nx / TILE) + 1) * TILE;
    }
  }
  const ny = p.y + p.vy;
  p.onGround = false;
  if (!rectHitsTiles(level, p.x, ny, PHYS.playerW, PHYS.playerH)) {
    p.y = ny;
  } else if (p.vy > 0) {
    p.y = Math.floor((ny + PHYS.playerH) / TILE) * TILE - PHYS.playerH;
    p.vy = 0;
    p.onGround = true;
  } else {
    p.y = (Math.floor(ny / TILE) + 1) * TILE;
    p.vy = 0;
  }

  p.frame++;
  if (p.x > p.bestX + 1) {
    p.bestX = p.x;
    p.lastProgress = p.frame;
  }

  if (spikeHit(level, p, opts.hide)) return { type: 'death', cause: 'spike' };
  if (sawHit(level, p, p.frame, opts.sawFrame, opts.hide)) return { type: 'death', cause: 'saw' };
  if (p.y > level.h * TILE + 2 * TILE && !opts.noPit) return { type: 'death', cause: 'pit' };
  if (reachedFinish(level, p)) return { type: 'finish' };
  if (!opts.noTimeout) {
    if (p.frame - p.lastProgress > PHYS.stuckFrames) return { type: 'death', cause: 'stuck' };
    if (p.frame >= PHYS.maxFrames) return { type: 'death', cause: 'stuck' };
  }
  return null;
}
