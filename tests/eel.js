// A small stand-in for REAPER's JSFX engine: turns a .jsfx file into JavaScript
// so the plug-ins can be run and drawn without REAPER. It covers only what
// these plug-ins use. It is a test tool, not a replacement for a try in REAPER.
'use strict';
const fs = require('fs');

function tokenize(src) {
  const out = [];
  const re = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|\s+|("(?:[^"\\]|\\.)*")|('(?:[^'\\]|\\.)*')|(#\w*)|(\$pi|\$e)|(\d+\.?\d*|\.\d+)|([A-Za-z_][\w.]*)|(===|!==|==|!=|<=|>=|&&|\|\||<<|>>|\+=|-=|\*=|\/=|\^=|%=|\|=|&=|[-+*\/%^&|~!<>=?:;,()\[\]])/gy;
  let line = 1;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex, m = re.exec(src);
    if (!m) throw new Error('cannot read line ' + line + ': ' + src.slice(at, at + 30));
    const kinds = ['str', 'chr', 'hash', 'cst', 'num', 'id', 'op'];
    for (let k = 0; k < kinds.length; k++) if (m[k + 1] !== undefined) out.push({ k: kinds[k], v: m[k + 1], line });
    line += (m[0].match(/\n/g) || []).length;
  }
  out.push({ k: 'eof', v: 'eof', line });
  return out;
}

const BIN = [['||', '&&'], ['<', '>', '<=', '>=', '==', '!=', '===', '!=='], ['&', '|', '~'], ['+', '-'], ['*', '/'], ['<<', '>>'], ['%'], ['^']];
const ASSIGN = ['=', '+=', '-=', '*=', '/=', '^=', '%=', '|=', '&='];

class Compiler {
  constructor(builtins) { this.funcs = {}; this.globals = new Set(); this.builtins = builtins; this.code = []; this.uninit = new Set(); }
  section(src, name) {
    this.t = tokenize(src); this.p = 0; this.scope = null;
    const body = this.block('eof');
    this.code.push(`S.${name} = () => ${body};`);
  }
  get cur() { return this.t[this.p]; }
  is(v) { return this.cur.v === v && this.cur.k !== 'str'; }
  take(v) { if (!this.is(v)) this.fail(`expected ${v}, found ${this.cur.v}`); return this.t[this.p++]; }
  fail(m) { throw new Error(`line ${this.cur.line}: ${m}`); }
  block(end) {
    const parts = [];
    while (!this.is(end)) {
      if (this.is(';')) { this.p++; continue; }
      if (this.cur.k === 'id' && this.cur.v === 'function') { this.func(); continue; }
      parts.push(this.expr());
      if (!this.is(end)) this.take(';');
    }
    return parts.length ? '(' + parts.join(', ') + ')' : '0';
  }
  names() {
    const r = [];
    this.take('(');
    while (!this.is(')')) { if (this.is(',')) this.p++; else r.push(this.t[this.p++].v.toLowerCase()); }
    this.take(')');
    return r;
  }
  func() {
    this.p++;
    const name = this.t[this.p++].v.toLowerCase();
    if (this.funcs[name] !== undefined || this.builtins.has(name)) this.fail('function defined twice: ' + name);
    const params = this.names();
    let locals = [];
    if (this.is('local')) { this.p++; locals = this.names(); }
    this.scope = { name, vars: new Set([...params, ...locals]) };
    this.take('(');
    const body = this.block(')');
    this.take(')');
    this.scope = null;
    this.funcs[name] = params.length;
    // parameters and locals keep their value between calls, as in REAPER
    const v = (x) => `L_${name}_${x}`;
    this.code.push(`let ${[...params, ...locals].map((x) => v(x) + ' = 0').concat('L_' + name + '__ = 0').join(', ')};`);
    this.code.push(`function F_${name}(${params.map((_, i) => 'a' + i).join(', ')}) { ${params.map((x, i) => `${v(x)} = a${i};`).join(' ')} return ${body}; }`);
  }
  expr() {
    const left = this.ternary();
    if (this.cur.k === 'op' && ASSIGN.includes(this.cur.v)) {
      const op = this.t[this.p++].v, right = this.expr();
      if (!left.lv) this.fail('cannot assign to this');
      return left.set(op === '=' ? right : null, op.slice(0, -1), right);
    }
    return left.s;
  }
  ternary() {
    const c = this.binary(0);
    if (!this.is('?')) return c;
    this.p++;
    const a = this.expr();
    let b = '0';
    if (this.is(':')) { this.p++; b = this.expr(); }
    return { s: `(T(${c.s}) ? ${a} : ${b})` };
  }
  binary(l) {
    if (l === BIN.length) return this.unary();
    let a = this.binary(l + 1);
    while (this.cur.k === 'op' && BIN[l].includes(this.cur.v)) {
      const op = this.t[this.p++].v, b = this.binary(l + 1);
      a = { s: this.bin(op, a.s, b.s) };
    }
    return a;
  }
  bin(op, a, b) {
    switch (op) {
      case '||': return `(T(${a}) || T(${b}) ? 1 : 0)`;
      case '&&': return `(T(${a}) && T(${b}) ? 1 : 0)`;
      case '==': return `(Math.abs(${a} - ${b}) < 0.00001 ? 1 : 0)`;
      case '!=': return `(Math.abs(${a} - ${b}) >= 0.00001 ? 1 : 0)`;
      case '===': case '!==': case '<': case '>': case '<=': case '>=': return `(${a} ${op} ${b} ? 1 : 0)`;
      case '^': return `Math.pow(${a}, ${b})`;
      case '%': return `MOD(${a}, ${b})`;
      case '&': case '|': return `(Math.trunc(${a}) ${op} Math.trunc(${b}))`;
      default: return `(${a} ${op} ${b})`;
    }
  }
  unary() {
    if (this.is('-')) { this.p++; return { s: `(-${this.unary().s})` }; }
    if (this.is('+')) { this.p++; return this.unary(); }
    if (this.is('!')) { this.p++; return { s: `(T(${this.unary().s}) ? 0 : 1)` }; }
    return this.postfix();
  }
  place(ref) { return { s: ref, lv: true, set: (v, op, r) => v !== null ? `(${ref} = ${v})` : `(${ref} = ${this.bin(op, ref, r)})` }; }
  postfix() {
    let e;
    const t = this.t[this.p++];
    if (t.k === 'num') e = { s: String(parseFloat(t.v)) };
    else if (t.k === 'cst') e = { s: t.v === '$pi' ? 'Math.PI' : 'Math.E' };
    else if (t.k === 'str') e = { s: t.v };
    else if (t.k === 'chr') e = { s: String(t.v.charCodeAt(1)) };
    else if (t.k === 'hash') e = { s: `STR(${JSON.stringify(t.v)})` };
    else if (t.v === '(' && t.k === 'op') { const b = this.block(')'); this.take(')'); e = { s: b }; }
    else if (t.k === 'id') {
      const n = t.v.toLowerCase();
      if (n === 'gmem' && this.is('[')) {
        this.p++; const i = this.expr(); this.take(']');
        const box = `G[IX(${i})]`;
        e = this.place(box);
      } else if (this.is('(')) e = { s: this.call(n) };
      else if (this.scope && this.scope.vars.has(n)) e = this.place(`L_${this.scope.name}_${n}`);
      else { this.globals.add(n); e = this.place('V.' + n); }
    } else { this.p--; this.fail('unexpected ' + t.v); }
    while (this.is('[')) {
      this.p++; const i = this.is(']') ? '0' : this.expr(); this.take(']');
      e = this.place(`M[IX(${e.s} + ${i})]`);
    }
    return e;
  }
  call(n) {
    this.take('(');
    if (n === 'loop') {
      const c = this.expr(); this.take(','); const b = this.block(')'); this.take(')');
      return `LOOP(${c}, () => ${b})`;
    }
    if (n === 'while') {
      const c = this.block(')'); this.take(')');
      this.take('('); const b = this.block(')'); this.take(')');
      return `WHILE(() => T(${c}), () => ${b})`;
    }
    const args = [], raw = [];
    while (!this.is(')')) { if (this.is(',')) { this.p++; continue; } const s = this.p; args.push(this.expr()); raw.push(this.t[s].v.toLowerCase()); }
    this.take(')');
    if (this.funcs[n] !== undefined) {
      if (this.funcs[n] !== args.length) this.fail(`${n} takes ${this.funcs[n]} values, got ${args.length}`);
      return `F_${n}(${args.join(', ')})`;
    }
    if (!this.builtins.has(n)) this.fail('unknown function ' + n);
    if (n === 'gfx_measurestr') return `(R = B.gfx_measurestr(${args[0]}), ${args[1]} = R[0], ${args[2]} = R[1])`;
    if (n === 'file_var') return `(${args[1]} = B.file_var(${args[1]}))`;
    if (n === 'slider_automate') return `B.slider_automate(${args[0]}, ${JSON.stringify(raw[0])})`;
    return `B.${n}(${args.join(', ')})`;
  }
}

function fftInPlace(M, p, n) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) for (const o of [0, 1]) { const t = M[p + 2 * i + o]; M[p + 2 * i + o] = M[p + 2 * j + o]; M[p + 2 * j + o] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len;
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const u = p + 2 * i, v = u + len, x = M[v] * c - M[v + 1] * s, y = M[v] * s + M[v + 1] * c;
        M[v] = M[u] - x; M[v + 1] = M[u + 1] - y; M[u] += x; M[u + 1] += y;
      }
    }
  }
}

// world: { now, gmem, track(plugin) }
function load(file, world, opt = {}) {
  const text = fs.readFileSync(file, 'utf8');
  const parts = text.split(/^@(\w+)([^\n]*)$/m);
  const V = { srate: 48000, samplesblock: 512, spl0: 0, spl1: 0, gfx_w: 0, gfx_h: 0, gfx_x: 0, gfx_y: 0, gfx_texth: 0,
    gfx_ext_retina: 0, mouse_x: -1, mouse_y: -1, mouse_cap: 0, mouse_wheel: 0, ext_noinit: 0 };
  const M = new Float64Array(1 << 18), G = world.gmem, strings = {}, ops = [], automated = [];
  for (const m of parts[0].matchAll(/^slider(\d+):([-\d.]+)</gm)) V['slider' + m[1]] = parseFloat(m[2]);
  const STR = (n) => strings[n] || (strings[n] = { v: '' });
  const val = (s) => (typeof s === 'string' ? s : s.v);
  const fmt = (f, a) => { let i = 0; return val(f).replace(/%%|%(\.\d+)?([dfsc])/g, (m, d, k) => m === '%%' ? '%' : k === 'd' ? String(Math.trunc(a[i++]))
    : k === 'f' ? a[i++].toFixed(d ? +d.slice(1) : 6) : k === 'c' ? String.fromCharCode(a[i++]) : val(a[i++])); };
  let font = 0, fonts = {}, state = null, menu = null;
  const size = () => (fonts[font] || { size: 12 }).size;
  const width = (s) => Math.round(Buffer.from(s, 'latin1').toString('utf8').length * size() * (opt.charWidth || 0.6));
  const B = {
    min: Math.min, max: Math.max, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, exp: Math.exp, log: Math.log,
    log10: Math.log10, sin: Math.sin, cos: Math.cos, pow: Math.pow, sign: Math.sign, rand: (n) => world.rand() * n,
    memset: (p, v, n) => { M.fill(v, p, p + n); return p; }, fft: (p, n) => { fftInPlace(M, p, n); return p; }, fft_permute: (p) => p,
    sprintf: (d, f, ...a) => { d.v = fmt(f, a); return d; }, strcpy: (d, s) => { d.v = val(s); return d; }, strcat: (d, s) => { d.v += val(s); return d; },
    strlen: (s) => val(s).length, str_getchar: (s, i) => val(s).charCodeAt(i) || 0, time_precise: () => world.now,
    slider_automate: (v, name) => { automated.push(name.startsWith('slider') ? name : v); return 0; },
    get_host_placement: () => (opt.track === undefined ? -1 : opt.track - 1), gfx_getchar: () => (keys.length ? keys.shift() : 0),
    file_avail: () => (state.write ? -1 : state.data.length - state.pos),
    file_var: (v) => { if (state.write) { state.data.push(v); return v; } return state.pos < state.data.length ? state.data[state.pos++] : 0; },
    file_mem: (h, p, n) => { for (let i = 0; i < n; i++) { if (state.write) state.data.push(M[p + i]); else M[p + i] = state.pos < state.data.length ? state.data[state.pos++] : 0; } return n; },
    gfx_set: (r, g, b, a) => { V.gfx_r = r; V.gfx_g = g === undefined ? r : g; V.gfx_b = b === undefined ? r : b; V.gfx_a = a === undefined ? 1 : a; return 0; },
    gfx_rect: (x, y, w, h) => ops.push(['rect', col(), x, y, w, h]), gfx_line: (a, b, c, d) => ops.push(['line', col(), a, b, c, d]),
    gfx_circle: (x, y, r, f) => ops.push(['circle', col(), x, y, r, f || 0]),
    gfx_setfont: (i, name, sz) => { font = i; if (name) fonts[i] = { name: val(name), size: sz }; V.gfx_texth = Math.round(size() * 1.17); return 0; },
    gfx_measurestr: (s) => [width(val(s)), V.gfx_texth],
    gfx_drawstr: (s, flags, right) => { s = val(s); if (right !== undefined) while (s && V.gfx_x + width(s) > right + 0.5) s = s.slice(0, -1); ops.push(['text', col(), V.gfx_x, V.gfx_y, size(), Buffer.from(val(s), 'latin1').toString('utf8'), width(val(s))]); V.gfx_x += width(val(s)); return 0; },
    gfx_showmenu: (s) => { api.lastMenu = val(s); const r = menu === null ? 0 : menu; menu = null; return r; },
  };
  const keys = [];
  const col = () => [V.gfx_r, V.gfx_g, V.gfx_b, V.gfx_a];
  const T = (x) => (typeof x === 'object' || typeof x === 'string' ? true : Math.abs(x) >= 0.00001);
  const IX = (x) => { const i = Math.floor(x + 0.00001); if (!(i >= 0 && i < M.length)) throw new Error('memory address out of range: ' + x); return i; };
  const MOD = (a, b) => { b = Math.trunc(Math.abs(b)); return b ? Math.trunc(Math.abs(a)) % b : 0; };
  const LOOP = (n, f) => { let r = 0; for (n = Math.floor(n + 0.00001); n > 0; n--) r = f(); return r; };
  const WHILE = (c, f) => { let i = 0; while (c()) { f(); if (++i > 1048576) throw new Error('endless loop'); } return 0; };
  const c = new Compiler(new Set(Object.keys(B)));
  const lineOf = (name) => text.slice(0, text.indexOf('\n@' + name)).split('\n').length;
  for (let i = 1; i < parts.length; i += 3) {
    try { c.section(parts[i + 2], parts[i]); } catch (e) { throw new Error(`${file} @${parts[i]} (section starts at line ${lineOf(parts[i])}) ${e.message}`); }
  }
  for (const g of c.globals) if (V[g] === undefined) V[g] = 0;
  const S = {};
  new Function('S', 'V', 'M', 'G', 'B', 'T', 'IX', 'MOD', 'LOOP', 'WHILE', 'STR', 'let R;' + c.code.join('\n'))(S, V, M, G, B, T, IX, MOD, LOOP, WHILE, STR);
  const api = {
    V, M, ops, automated, keys, S, str: (n) => STR(n).v,
    menu: (n) => { menu = n; },
    process(L, R) {
      V.samplesblock = L.length;
      S.block();
      for (let i = 0; i < L.length; i++) { V.spl0 = L[i]; V.spl1 = R[i]; S.sample(); L[i] = V.spl0; R[i] = V.spl1; }
    },
    frame(w, h) { V.gfx_w = w; V.gfx_h = h; ops.length = 0; S.gfx(); return ops; },
    save() { state = { write: true, data: [], pos: 0 }; S.serialize(); return state.data; },
    restore(data) { state = { write: false, data, pos: 0 }; S.serialize(); },
  };
  S.init();
  return api;
}
module.exports = { load };
