// Draws the picture used in the README: the master window with made-up stems.
// Usage: node tests/picture.js <drawings.json>   then tests/draw.py
'use strict';
const fs = require('fs'), path = require('path'), { load } = require('./eel.js');
let r = 7;
const rand = () => (r = (r * 16807) % 2147483647) / 2147483647;
const w = { now: 100, gmem: new Float64Array(1 << 18), rand }, dir = path.join(__dirname, '..');
const stems = [ // name, noise smoothing, level, tone, bands: [slot, type, Hz, dB, Q]
  ['Drums', 0.5, 0.05, 90, [[3, 0, 380, -4, 1.1], [6, 2, 9000, 3, 0.7]]],
  ['Bass', 0.012, 0.8, 55, [[1, 4, 32, 0, 0.707], [3, 0, 210, -3.5, 1.2]]],
  ['Keys', 0.09, 0.2, 330, [[4, 0, 1100, 4.5, 0.9], [2, 1, 160, -5, 0.7]]],
  ['Strings', 0.2, 0.06, 660, [[5, 0, 3200, -4.5, 1]]],
  ['Vocals', 0.3, 0.07, 500, [[5, 0, 4200, 3, 0.9]]],
].map(([name, k, level, tone, bands], i) => {
  const p = load(path.join(dir, 'lever_linkq_stem.jsfx'), w, { track: i + 1 });
  for (const [b, ...v] of bands) [1, ...v].forEach((x, j) => { p.V['slider' + (2 + (b - 1) * 5 + j)] = x; });
  p.V.name_len = name.length;
  [...name].forEach((c, j) => { p.M[p.V.m_name + j] = c.charCodeAt(0); });
  return { p, k, level, tone, low: 0 };
});
const master = load(path.join(dir, 'lever_linkq_master.jsfx'), w, { track: 0 }), N = 512;
master.V.gfx_ext_retina = 2;
for (let b = 0, n = 0; b < 220; b++, n += N) {
  const L = new Float64Array(N), R = new Float64Array(N);
  for (const s of stems) {
    const a = new Float64Array(N);
    for (let i = 0; i < N; i++) { s.low += (rand() * 2 - 1 - s.low) * s.k; a[i] = s.low * s.level + 0.004 * Math.sin(2 * Math.PI * s.tone * (n + i) / 48000); }
    const c = a.slice(); s.p.process(a, c);
    for (let i = 0; i < N; i++) { L[i] += a[i]; R[i] += c[i]; }
  }
  master.process(L, R); w.now += N / 48000;
  w.gmem[2] = b;                    // the helper is running
  master.V.sel_e = 3;               // Keys
  if (b % 20 === 0 || b === 219) master.frame(2480, 1600);
}
master.V.sel_b = 3; w.gmem[2]++; master.frame(2480, 1600);
fs.writeFileSync(process.argv[2], JSON.stringify({ main: { w: 2480, h: 1600, ops: master.ops } }));
