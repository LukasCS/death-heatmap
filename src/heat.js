// Draws a level and a death heatmap into an RGBA pixel buffer. The headless
// tool turns the buffer into a PNG; the browser page puts it on a canvas.

import { TILE, sawPos } from './engine.js';

export const PX_PER_TILE = 8;

function setPx(buf, w, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= w) return;
  const i = (y * w + x) * 4;
  if (i < 0 || i >= buf.length) return;
  const k = a / 255;
  buf[i] = buf[i] * (1 - k) + r * k;
  buf[i + 1] = buf[i + 1] * (1 - k) + g * k;
  buf[i + 2] = buf[i + 2] * (1 - k) + b * k;
  buf[i + 3] = 255;
}

export function drawLevel(level) {
  const s = PX_PER_TILE;
  const w = level.w * s;
  const h = level.h * s;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = 22;
    buf[i * 4 + 1] = 26;
    buf[i * 4 + 2] = 38;
    buf[i * 4 + 3] = 255;
  }
  for (let ty = 0; ty < level.h; ty++) {
    for (let tx = 0; tx < level.w; tx++) {
      const c = level.tiles[ty][tx];
      for (let py = 0; py < s; py++) {
        for (let px = 0; px < s; px++) {
          const X = tx * s + px;
          const Y = ty * s + py;
          if (c === '#') {
            const edge = py === 0 || px === 0;
            setPx(buf, w, X, Y, edge ? 120 : 84, edge ? 128 : 90, edge ? 140 : 104);
          } else if (c === '^') {
            const half = s / 2;
            const dy = py - half;
            if (dy >= 0 && Math.abs(px - half + 0.5) <= dy * 0.9) setPx(buf, w, X, Y, 230, 230, 240);
          } else if (c === 'v') {
            const half = s / 2;
            if (py < half && Math.abs(px - half + 0.5) <= (half - py) * 0.9) setPx(buf, w, X, Y, 230, 230, 240);
          }
        }
      }
    }
  }
  // saw paths and blades
  const scale = s / TILE;
  for (const saw of level.saws) {
    for (let f = 0; f < saw.period; f += 2) {
      const p = sawPos(saw, f);
      setPx(buf, w, Math.round(p.x * scale), Math.round(p.y * scale), 170, 170, 190, 120);
    }
    const p = sawPos(saw, 0);
    const r = Math.max(2, Math.round(p.r * scale));
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) setPx(buf, w, Math.round(p.x * scale) + dx, Math.round(p.y * scale) + dy, 200, 200, 215, 200);
      }
    }
  }
  // start (green) and finish (yellow)
  for (let py = 0; py < s; py++) {
    for (let px = 2; px < s - 2; px++) {
      setPx(buf, w, level.start.tx * s + px, level.start.ty * s + py, 80, 210, 120);
    }
  }
  for (let py = -s; py < s; py++) {
    setPx(buf, w, level.finish.tx * s + 1, level.finish.ty * s + py, 240, 220, 90);
    for (let px = 2; px < s - 1 && py < 0; px++) setPx(buf, w, level.finish.tx * s + px, level.finish.ty * s + py, 240, 220, 90);
  }
  return { w, h, buf };
}

// Gaussian density of deaths on the pixel grid. Returns { w, h, d, max }.
export function deathDensity(level, deaths, sigmaTiles = 0.9) {
  const s = PX_PER_TILE;
  const w = level.w * s;
  const h = level.h * s;
  const d = new Float32Array(w * h);
  const sig = sigmaTiles * s;
  const R = Math.ceil(sig * 3);
  const k = [];
  for (let i = -R; i <= R; i++) k.push(Math.exp(-(i * i) / (2 * sig * sig)));
  for (const de of deaths) {
    const cx = Math.round((de.x / TILE) * s);
    const cy = Math.min(h - 1, Math.round((de.y / TILE) * s));
    for (let dy = -R; dy <= R; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= h) continue;
      for (let dx = -R; dx <= R; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= w) continue;
        d[y * w + x] += k[dy + R] * k[dx + R];
      }
    }
  }
  let max = 0;
  for (const v of d) if (v > max) max = v;
  return { w, h, d, max };
}

// Colour ramp: none -> orange -> red -> white for the busiest spots.
function ramp(t) {
  if (t < 0.5) return [255, 140 + 40 * (0.5 - t) * 2, 40];
  if (t < 0.85) return [255, Math.round(140 - 120 * ((t - 0.5) / 0.35)), 40];
  const u = (t - 0.85) / 0.15;
  return [255, Math.round(20 + 235 * u), Math.round(40 + 215 * u)];
}

// norm: density value drawn at full strength (pass the same value for both
// versions of a level so the two pictures can be compared).
export function drawHeat(level, deaths, norm) {
  const base = drawLevel(level);
  const dens = deathDensity(level, deaths);
  const n = norm || dens.max || 1;
  for (let i = 0; i < dens.d.length; i++) {
    const t = Math.min(1, dens.d[i] / n);
    if (t < 0.03) continue;
    const [r, g, b] = ramp(t);
    const a = Math.round(255 * Math.min(0.9, 0.25 + t));
    setPx(base.buf, base.w, i % base.w, Math.floor(i / base.w), r, g, b, a);
  }
  return { ...base, max: dens.max };
}
