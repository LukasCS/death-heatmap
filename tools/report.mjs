// Writes the results table (from telemetry/summary.json) into README.md and
// docs/DESIGN.md between the results:start and results:end markers, so the
// numbers in the documents are always the measured ones.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SHIPPED } from '../src/levels.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const pct = (v) => `${(v * 100).toFixed(1)}%`;

export function tableMarkdown() {
  const rows = JSON.parse(readFileSync(join(ROOT, 'telemetry', 'summary.json'), 'utf8'));
  const lines = [
    '| Level | Version | Ships | All testers | Newcomers | Regulars | Experts | Share of deaths at the busiest spot |',
    '|---|---|---|---:|---:|---:|---:|---|',
  ];
  for (const s of SHIPPED) {
    for (const r of rows.filter((x) => x.level === s.id)) {
      const total = Object.values(r.causes).reduce((a, b) => a + b, 0);
      const h = r.hotSpots[0];
      const spot = h ? `${pct(h.deaths / total)} (tiles ${h.tx0} to ${h.tx1}, ${Object.keys(h.causes).join(' and ')})` : 'no deaths';
      lines.push(
        `| ${r.name} (${r.level}) | v${r.version} | ${r.version === s.version ? 'yes' : ''} | ${pct(r.completion)} | ${pct(r.byProfile.newcomer)} | ${pct(r.byProfile.regular)} | ${pct(r.byProfile.expert)} | ${spot} |`,
      );
    }
  }
  return lines.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const table = tableMarkdown();
  for (const doc of ['README.md', 'docs/DESIGN.md']) {
    const path = join(ROOT, doc);
    const text = readFileSync(path, 'utf8');
    const re = /<!-- results:start -->[\s\S]*?<!-- results:end -->/;
    if (!re.test(text)) throw new Error(`${doc}: no results markers`);
    writeFileSync(path, text.replace(re, `<!-- results:start -->\n${table}\n<!-- results:end -->`));
    console.log(`updated ${doc}`);
  }
}
