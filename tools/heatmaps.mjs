// Turns telemetry/*.json into heatmaps/<level>-v<version>.png. Both versions
// of a level use the same colour scale (the busiest spot in either version),
// so a spot that cools down in version 2 really had fewer deaths.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { LEVELS } from '../src/levels.js';
import { parseLevel } from '../src/engine.js';
import { drawHeat, deathDensity } from '../src/heat.js';
import { encodePng } from './png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(ROOT, 'heatmaps'), { recursive: true });

const ids = [...new Set(LEVELS.map((l) => l.id))];
for (const id of ids) {
  const versions = LEVELS.filter((l) => l.id === id);
  const data = versions
    .map((def) => {
      const f = join(ROOT, 'telemetry', `${id}-v${def.version}.json`);
      if (!existsSync(f)) return null;
      return { def, level: parseLevel(def), t: JSON.parse(readFileSync(f, 'utf8')) };
    })
    .filter(Boolean);
  const norm = Math.max(1e-9, ...data.map((x) => deathDensity(x.level, x.t.deaths).max));
  for (const { def, level, t } of data) {
    const img = drawHeat(level, t.deaths, norm);
    const out = join(ROOT, 'heatmaps', `${id}-v${def.version}.png`);
    writeFileSync(out, encodePng(img.w, img.h, Buffer.from(img.buf.buffer)));
    console.log(`wrote heatmaps/${id}-v${def.version}.png (${t.deaths.length} deaths)`);
  }
}
