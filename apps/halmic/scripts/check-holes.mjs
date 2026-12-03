// Layout check (needs Chrome and a running server: PORT=4563 node serve.mjs): every cluster of the Watch bento must be hole-free at 4 / 3 / 2 columns with 0..6 clips, and every project must stay one contiguous group; New, Play, Work, Posts (when present) and Elsewhere are checked at each width too; New must be one row at 4 and 3 columns (its three tiles side by side) and two rows at 2.
// usage: node scripts/check-holes.mjs [base-url]   (uses scripts/shot.mjs for the headless Chrome session)
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const base = process.argv[2] ?? 'http://localhost:4563';
// occupancy grid per cluster from the tiles' rectangles: unit = column width + gap; holes = cells in the rows used that no tile covers; ok = no two tiles overlap, every tile sits inside its cluster's box and the clusters stack without touching (a project's tiles stay together)
const probe = (sel) => `(() => { const b = document.querySelector('${sel}'); if (!b) return JSON.stringify({ skip: true }); const cols = parseInt(getComputedStyle(b).getPropertyValue('--cols'), 10); const bb = b.getBoundingClientRect(); const gap = parseFloat(getComputedStyle(b.querySelector('.cl')).gap); const cw = (bb.width - gap * (cols - 1)) / cols; let holes = 0, ok = true, rows = 0, n = 0, prev = -1;
for (const cl of b.querySelectorAll(':scope > .cl')) { n++; const cb = cl.getBoundingClientRect(); if (cb.top < prev - 0.5) ok = false; prev = cb.bottom; const occ = new Set(); let cr = 0;
for (const t of cl.children) { const r = t.getBoundingClientRect(); if (r.left < cb.left - 1 || r.right > cb.right + 1 || r.top < cb.top - 1 || r.bottom > cb.bottom + 1) ok = false; const c0 = Math.round((r.left - cb.left) / (cw + gap)), r0 = Math.round((r.top - cb.top) / (cw + gap)), cs = Math.round((r.width + gap) / (cw + gap)), rs = Math.round((r.height + gap) / (cw + gap)); for (let y = r0; y < r0 + rs; y++) for (let x = c0; x < c0 + cs; x++) { if (occ.has(y * 10 + x)) ok = false; occ.add(y * 10 + x); } cr = Math.max(cr, r0 + rs); }
holes += cr * cols - occ.size; rows += cr; }
return JSON.stringify({ cols, clusters: n, rows, holes, ok }); })()`.replace(/\s+/g, ' ');
let fail = 0;
const run = (sel, n, w, cols, rows) => {
  const url = `${base}/?motion=0&clips=${n ? 'demo&n=' + n : 'none'}`;   // motion=0: nothing animates, so boxes are the laid-out ones
  const r = spawnSync('node', [path.join(here, 'shot.mjs'), url, path.join(os.tmpdir(), 'holes.jpg'), String(w), '900', 'jpg', '700', `eval=${probe(sel)}`], { encoding: 'utf8' });
  const m = r.stdout.match(/eval: (".*")/);
  const res = m ? JSON.parse(JSON.parse(m[1])) : null;
  if (res?.skip) return console.log(`skip ${sel} (not on the page)`);
  const good = res && res.cols === cols && res.holes === 0 && res.ok && (rows === undefined || res.rows === rows);
  if (!good) fail++;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${sel} clips=${n} width=${w}`, res ? JSON.stringify(res) : r.stderr.slice(0, 200));
};
for (const [w, cols] of [[1440, 4], [800, 3], [390, 2]]) {
  for (const n of [0, 1, 2, 3, 4, 5, 6]) run('.b-watch', n, w, cols);
  run('.b-new', 0, w, cols, cols === 2 ? 2 : 1);
  for (const sel of ['.b-play', '.b-work', '.b-posts', '.b-else']) run(sel, 0, w, cols);
}
process.exit(fail ? 1 : 0);
