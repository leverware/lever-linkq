// Runs both plug-ins in the stand-in engine and checks what they do.
// Usage: node tests/run.js [folder with the .jsfx files] [file for the drawings]
'use strict';
const path = require('path'), fs = require('fs');
const { load } = require('./eel.js');
const dir = process.argv[2] || path.join(__dirname, '..');
const STEM = path.join(dir, 'lever_linkq_stem.jsfx'), MASTER = path.join(dir, 'lever_linkq_master.jsfx');
const SR = 48000, BLOCK = 512;
let failed = 0, passed = 0;
const check = (what, ok, info = '') => { ok ? passed++ : failed++; console.log((ok ? 'ok    ' : 'FAILED') + ' ' + what + (info ? '   ' + info : '')); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const newWorld = () => { let s = 12345; return { now: 100, gmem: new Float64Array(1 << 18), rand: () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 }; };
const G = { base: 16, size: 512 };

// run a sine through a plug-in and return the gain in dB
function gainAt(p, world, f, secs = 0.6) {
  let e0 = 0, e1 = 0, n = 0;
  const blocks = Math.ceil(secs * SR / BLOCK);
  for (let b = 0; b < blocks; b++) {
    const L = new Float64Array(BLOCK), R = new Float64Array(BLOCK);
    for (let i = 0; i < BLOCK; i++, n++) L[i] = R[i] = 0.25 * Math.sin(2 * Math.PI * f * n / SR);
    const inp = L.slice();
    p.process(L, R); world.now += BLOCK / SR;
    if (b > blocks / 2) for (let i = 0; i < BLOCK; i++) { e0 += inp[i] ** 2; e1 += L[i] ** 2; }
  }
  return 10 * Math.log10(Math.max(e1, 1e-20) / e0);
}
const setBand = (p, b, on, type, f, g, q) => { const s = 2 + (b - 1) * 5; [on, type, f, g, q].forEach((v, i) => { p.V['slider' + (s + i)] = v; }); };

// ---- filters
{
  const w = newWorld(), p = load(STEM, w, { track: 1 });
  check('flat EQ leaves the sound alone', near(gainAt(p, w, 1000), 0, 0.0001));
  const cases = [['bell +6 dB at 1 kHz', 3, 0, 1000, 6, 1, [[1000, 6], [30, 0]]], ['bell -9 dB at 200 Hz', 3, 0, 200, -9, 2, [[200, -9], [8000, 0]]],
    ['low shelf +4 dB', 3, 1, 100, 4, 0.707, [[20, 4], [100, 2], [5000, 0]]], ['high shelf -6 dB', 3, 2, 5000, -6, 0.707, [[5000, -3], [100, 0]]],
    ['high-pass 12 dB per octave', 3, 3, 100, 0, 0.707, [[100, -3], [50, -12.3], [2000, 0]]], ['high-pass 24 dB per octave', 3, 4, 100, 0, 0.707, [[100, -3], [50, -24.1], [2000, 0]]],
    ['low-pass 12 dB per octave', 3, 5, 1000, 0, 0.707, [[1000, -3], [100, 0]]], ['low-pass 24 dB per octave', 3, 6, 1000, 0, 0.707, [[1000, -3], [2000, -24.3]]]];
  for (const [name, b, t, f, g, q, probes] of cases) {
    setBand(p, b, 1, t, f, g, q);
    const r = probes.map(([pf, want]) => [pf, want, gainAt(p, w, pf)]);
    check(name, r.every(([, want, got]) => near(got, want, 0.35)), r.map(([pf, , got]) => `${pf} Hz ${got.toFixed(2)} dB`).join(', '));
  }
  setBand(p, 3, 1, 7, 1000, 0, 4);
  check('notch removes its frequency', gainAt(p, w, 1000) < -40);
  setBand(p, 3, 1, 0, 1000, 0, 1); p.V.slider1 = -6;
  check('output gain', near(gainAt(p, w, 1000), -6, 0.01));
}

// ---- a session: three stems and a master
const w = newWorld();
const stems = [load(STEM, w, { track: 2 }), load(STEM, w, { track: 5 }), load(STEM, w, { track: 9 })];
const master = load(MASTER, w, { track: 0 });
const W = 1240, H = 800;
let phase = 0, seed = 1;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const lows = [0, 0, 0];
let level = { in: 0, out: 0 };
function play(seconds, solid) {
  level = { in: 0, out: 0 };
  for (let b = 0; b < seconds * SR / BLOCK; b++) {
    const sum = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
    stems.forEach((s, k) => {
      const L = new Float64Array(BLOCK), R = new Float64Array(BLOCK);
      for (let i = 0; i < BLOCK; i++) {
        const t = (phase + i) / SR;
        lows[k] += (noise() - lows[k]) * [0.01, 0.08, 0.6][k];
        L[i] = R[i] = lows[k] * [0.9, 0.35, 0.05][k] + 0.02 * Math.sin(2 * Math.PI * [60, 440, 3000][k] * t);
      }
      s.process(L, R);
      for (let i = 0; i < BLOCK; i++) { sum[0][i] += L[i]; sum[1][i] += R[i]; }
    });
    phase += BLOCK;
    const pre = sum[0].reduce((a, x) => a + x * x, 0);
    master.process(sum[0], sum[1]);
    level.in += pre; level.out += sum[0].reduce((a, x) => a + x * x, 0);
    w.now += BLOCK / SR;
    if (b % 3 === 0) { master.frame(W, H); stems[0].frame(1000, 600); }
  }
  return 10 * Math.log10(level.out);
}
const texts = (p) => p.ops.filter((o) => o[0] === 'text').map((o) => o[5]);
const find = (p, t) => p.ops.filter((o) => o[0] === 'text' && o[5] === t);
const move = (p, x, y, cap = 0) => { p.V.mouse_x = x; p.V.mouse_y = y; p.V.mouse_cap = cap; w.now += 0.03; p === master ? p.frame(W, H) : p.frame(1000, 600); };
const click = (p, x, y, mod = 0) => { w.now += 0.5; move(p, x, y, mod); move(p, x, y, 1 + mod); move(p, x, y, mod); };
const press = (p, t, n = 0) => { const o = find(p, t)[n]; if (!o) throw new Error('no control named ' + t); click(p, o[2] + 3, o[3] + 5); };
const drag = (p, x0, y0, x1, y1, mod = 0) => { w.now += 0.5; move(p, x0, y0, mod); move(p, x0, y0, 1 + mod); for (let i = 1; i <= 8; i++) { move(p, x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8, 1 + mod); } move(p, x1, y1, mod); };

play(1);
const slots = stems.map((s) => s.V.slot);
check('each stem takes its own place', new Set(slots).size === 3 && slots.every((s) => s >= 0), slots.join(' '));
check('the master lists every stem by track number', ['Track 2', 'Track 5', 'Track 9'].every((n) => texts(master).includes(n)));

// track names, as the helper script writes them
stems.forEach((s, k) => {
  const base = G.base + s.V.slot * G.size, name = Buffer.from(['Low drums', 'Warm pad', 'Bright lead'][k]);
  name.forEach((c, i) => { w.gmem[base + 256 + i] = c; });
  w.gmem[base + 290] = [2, 5, 9][k]; w.gmem[base + 7] = name.length;
});
play(0.2);
check('the master says when the helper is missing', texts(master).includes('helper. Run it from Actions.'));
check('track names show in the master', ['Low drums', 'Warm pad', 'Bright lead'].every((n) => texts(master).includes(n)));

// choose a stem and drag a band
press(master, 'Warm pad');
check('clicking a stem selects it', master.V.sel_e === stems[1].V.slot + 1);
play(0.1);
master.S.gfx();
{
  const V = master.V, x = V.gx + V.gw * Math.log(1000 / 20) / Math.log(1000), y = V.gy + V.gh / 2;
  drag(master, x, y, x, y - V.gh / 4);
  play(0.3);
  check('dragging in the master changes that stem', near(stems[1].V.slider20, 6, 0.3), `band 4 gain ${stems[1].V.slider20} dB`);
  check('the change is recorded as a parameter move', stems[1].automated.length > 0);
  check('other stems are untouched', stems[0].V.slider20 === 0 && stems[2].V.slider20 === 0);
}
// solo and hide
const before = w.gmem[3];
w.gmem[2] = 1; move(master, 1, 1); w.gmem[2] = 2; move(master, 1, 1);
press(master, 'solo', 1);
check('solo asks the helper to solo the right track', w.gmem[3] === before + 1 && w.gmem[4] === 5, 'track ' + w.gmem[4]);

// bypass all with matched loudness
setBand(stems[0], 3, 1, 0, 100, 9, 0.7);
const wet = play(4);
press(master, 'All EQs: on');
play(3);
const matched = play(4);
check('the stems see the bypass', stems.every((s) => s.V.a_byp === 1));
check('bypass keeps the loudness', near(wet, matched, 1), `${(matched - wet).toFixed(2)} dB apart`);
press(master, 'Same loudness: on'); play(2);
const raw = play(4);
check('without the match the level changes', Math.abs(raw - wet) > 1.5, `${(raw - wet).toFixed(2)} dB apart`);
press(master, 'Same loudness: off'); press(master, 'All EQs: bypassed'); play(3);
check('bypass switches off again', stems.every((s) => s.V.a_byp === 0) && near(master.V.a_mg, 1, 0.01));

// saved with the project
{
  master.V.ui_range = 24; master.V.ui_match = 0;
  const m2 = load(MASTER, newWorld(), {}); m2.restore(master.save());
  check('the master remembers its view', m2.V.ui_range === 24 && m2.V.ui_match === 0);
  master.V.ui_range = 12; master.V.ui_match = 1;
  const s2 = load(STEM, newWorld(), {}); s2.restore(stems[1].save());
  check('a stem remembers its place', s2.V.pref === stems[1].V.slot);
}
// a stem that stops disappears, and more than 32 do no harm
{
  const gone = stems.pop(); play(2);
  check('a stopped stem leaves the list', !texts(master).includes('Bright lead'));
  stems.push(gone); play(1);
  const w2 = newWorld(), many = Array.from({ length: 34 }, (_, i) => load(STEM, w2, { track: i + 1 }));
  for (let b = 0; b < 5; b++) { many.forEach((s) => s.process(new Float64Array(BLOCK), new Float64Array(BLOCK))); w2.now += 0.01; }
  const used = many.map((s) => s.V.slot).filter((s) => s >= 0);
  check('32 stems link, the rest wait', used.length === 32 && new Set(used).size === 32, `${used.length} linked`);
}
play(1.5); w.gmem[2] = 50; move(master, 1, 1); move(stems[0], 1, 1);
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify({ master: { w: W, h: H, ops: master.ops }, stem: { w: 1000, h: 600, ops: stems[0].ops } }));
// ---- the other screens: about, bypassed, no stems, many stems, small window, high resolution
if (process.argv[3]) {
  const shots = JSON.parse(fs.readFileSync(process.argv[3])), shot = (n, p, W1, H1) => { p.frame(W1, H1); p.frame(W1, H1); shots[n] = { w: W1, h: H1, ops: p.ops.slice() }; };
  master.V.ui_about = 1; shot('about', master, W, H); master.V.ui_about = 0;
  w.gmem[5] = 1; w.gmem[6] = w.now; stems[0].V.g_now = w.now; shot('bypassed', master, W, H); shot('stem_bypassed', stems[0], 1000, 600); w.gmem[5] = 0;
  shot('small', master, 900, 560);
  const w3 = newWorld(), empty = load(MASTER, w3, {}); w3.now += 5; shot('empty', empty, W, H);
  const lone = load(STEM, w3, {}); lone.V.name_edit = 1; lone.V.wait_t = 1; shot('typing', lone, 1000, 600);
  const many = Array.from({ length: 32 }, (_, i) => { const s = load(STEM, w3, { track: i + 1 }); setBand(s, 3, 1, 0, 60 * 1.18 ** i, i % 2 ? 4 : -5, 1); return s; });
  for (let b = 0; b < 8; b++) { many.forEach((s) => s.process(new Float64Array(BLOCK), new Float64Array(BLOCK))); w3.now += 0.01; }
  shot('many', empty, W, H);
  empty.V.gfx_ext_retina = 2; shot('retina', empty, W * 2, H * 2);
  fs.writeFileSync(process.argv[3], JSON.stringify(shots));
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
