/* WebXcel formula engine - tokenizer, parser, evaluator, 150+ functions, number formats.
   Works in the browser (window.XL) and in Node (module.exports) so it can be unit-tested. */
(function (root) {
'use strict';

const MAXR = 100000, MAXC = 702;
class XErr { constructor(e) { this.e = e; } toString() { return this.e; } }
const isErr = v => v instanceof XErr;
const E = { DIV: '#DIV/0!', VAL: '#VALUE!', REF: '#REF!', NAME: '#NAME?', NA: '#N/A', NUM: '#NUM!', CIRC: '#CIRC!', NULL: '#NULL!' };
const err = c => { throw new XErr(c); };

/* ---------- address helpers ---------- */
function colName(c) { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; }
function colIndex(s) { s = s.toUpperCase(); let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
function addr(r, c, abs) { return (abs ? '$' : '') + colName(c) + (abs ? '$' : '') + (r + 1); }
function parseAddr(a) {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(a.trim());
  if (!m) return null;
  return { r: +m[2] - 1, c: colIndex(m[1]) };
}

/* ---------- dates (Excel 1900 serials) ---------- */
const DAY = 86400000, EPOCH = Date.UTC(1899, 11, 30);
const toSerial = d => (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()) - EPOCH) / DAY;
const fromSerial = n => new Date(EPOCH + Math.round(n * DAY));
const dateSerial = (y, m, d) => (Date.UTC(y, m - 1, d) - EPOCH) / DAY;
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

/* ---------- tokenizer ---------- */
const RX = {
  ws: /\s+/y,
  num: /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y,
  str: /"(?:[^"]|"")*"/y,
  ref: /(?:(?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?(?![\w(])/y,
  col: /(?:(?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}(?![\w(])/y,
  id: /[A-Za-z_\\][\w.]*/y,
  op: /<=|>=|<>|[-+*\/^&=<>(),;%:]/y,
};
function tokenize(src) {
  const t = []; let i = 0;
  const m = (rx) => { rx.lastIndex = i; const r = rx.exec(src); return r && r.index === i ? r[0] : null; };
  while (i < src.length) {
    let s;
    if ((s = m(RX.ws))) { i += s.length; continue; }
    if ((s = m(RX.str))) { t.push({ k: 'str', v: s.slice(1, -1).replace(/""/g, '"') }); i += s.length; continue; }
    if ((s = m(RX.ref))) { t.push({ k: 'ref', v: s }); i += s.length; continue; }
    if ((s = m(RX.col))) { t.push({ k: 'col', v: s }); i += s.length; continue; }
    if ((s = m(RX.num))) { t.push({ k: 'num', v: parseFloat(s) }); i += s.length; continue; }
    if ((s = m(RX.id))) { t.push({ k: 'id', v: s }); i += s.length; continue; }
    if ((s = m(RX.op))) { t.push({ k: 'op', v: s }); i += s.length; continue; }
    if (src[i] === '#') { const mm = /#(?:REF!|N\/A|NAME\?|VALUE!|DIV\/0!|NUM!|NULL!)/y; mm.lastIndex = i; const r = mm.exec(src); if (r) { t.push({ k: 'err', v: r[0] }); i += r[0].length; continue; } }
    err(E.NAME);
  }
  return t;
}

function splitSheet(s) {
  const i = s.lastIndexOf('!');
  if (i < 0) return [null, s];
  let sh = s.slice(0, i);
  if (sh[0] === "'") sh = sh.slice(1, -1).replace(/''/g, "'");
  return [sh, s.slice(i + 1)];
}

/* ---------- parser ---------- */
function parse(src) {
  const toks = tokenize(src); let p = 0;
  const peek = () => toks[p], next = () => toks[p++];
  const isOp = (v) => peek() && peek().k === 'op' && peek().v === v;
  function cmp() {
    let a = cat();
    while (peek() && peek().k === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().v)) { const op = next().v; a = { t: 'bin', op, a, b: cat() }; }
    return a;
  }
  function cat() { let a = add(); while (isOp('&')) { next(); a = { t: 'bin', op: '&', a, b: add() }; } return a; }
  function add() { let a = mul(); while (isOp('+') || isOp('-')) { const op = next().v; a = { t: 'bin', op, a, b: mul() }; } return a; }
  function mul() { let a = pow(); while (isOp('*') || isOp('/')) { const op = next().v; a = { t: 'bin', op, a, b: pow() }; } return a; }
  function pow() { let a = unary(); while (isOp('^')) { next(); a = { t: 'bin', op: '^', a, b: unary() }; } return a; }
  function unary() {
    if (isOp('-')) { next(); return { t: 'un', op: '-', a: unary() }; }
    if (isOp('+')) { next(); return unary(); }
    return post();
  }
  function post() { let a = primary(); while (isOp('%')) { next(); a = { t: 'bin', op: '/', a, b: { t: 'num', v: 100 } }; } return a; }
  function primary() {
    const tk = next();
    if (!tk) err(E.VAL);
    if (tk.k === 'num') return { t: 'num', v: tk.v };
    if (tk.k === 'str') return { t: 'str', v: tk.v };
    if (tk.k === 'err') return { t: 'err', v: tk.v };
    if (tk.k === 'ref') {
      const [sheet, a] = splitSheet(tk.v);
      const parts = a.split(':');
      const A = parseAddr(parts[0]);
      if (parts.length === 1) return { t: 'ref', sheet, r: A.r, c: A.c, ar: /\$\d/.test(parts[0]), ac: parts[0][0] === '$' };
      const B = parseAddr(parts[1]);
      return { t: 'range', sheet, r1: Math.min(A.r, B.r), c1: Math.min(A.c, B.c), r2: Math.max(A.r, B.r), c2: Math.max(A.c, B.c) };
    }
    if (tk.k === 'col') {
      const [sheet, a] = splitSheet(tk.v);
      const [x, y] = a.replace(/\$/g, '').split(':');
      return { t: 'range', sheet, r1: 0, c1: Math.min(colIndex(x), colIndex(y)), r2: -1, c2: Math.max(colIndex(x), colIndex(y)) };
    }
    if (tk.k === 'id') {
      if (isOp('(')) {
        next(); const args = [];
        if (isOp(')')) { next(); return { t: 'fn', name: tk.v.toUpperCase(), args }; }
        for (;;) {
          if (isOp(',') || isOp(';')) { args.push({ t: 'empty' }); next(); continue; }
          args.push(cmp());
          if (isOp(',') || isOp(';')) { next(); if (isOp(')')) { args.push({ t: 'empty' }); next(); break; } continue; }
          if (isOp(')')) { next(); break; }
          err(E.VAL);
        }
        return { t: 'fn', name: tk.v.toUpperCase(), args };
      }
      const u = tk.v.toUpperCase();
      if (u === 'TRUE') return { t: 'bool', v: true };
      if (u === 'FALSE') return { t: 'bool', v: false };
      return { t: 'name', name: tk.v };
    }
    if (tk.k === 'op' && tk.v === '(') { const e = cmp(); if (!isOp(')')) err(E.VAL); next(); return e; }
    err(E.VAL);
  }
  const ast = cmp();
  if (p < toks.length) err(E.VAL);
  return ast;
}

/* ---------- coercion helpers ---------- */
const isArr = Array.isArray;
function num(v) {
  if (isErr(v)) throw v;
  if (isArr(v)) v = v[0] && isArr(v[0]) ? v[0][0] : v[0];
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isErr(v)) throw v;
  const s = String(v).trim().replace(/,/g, '');
  if (s !== '' && !isNaN(s)) return parseFloat(s);
  if (/^-?\d*\.?\d+%$/.test(s)) return parseFloat(s) / 100;
  err(E.VAL);
}
function str(v) {
  if (isErr(v)) throw v;
  if (isArr(v)) v = v[0] && isArr(v[0]) ? v[0][0] : v[0];
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return numToStr(v);
  return String(v);
}
function numToStr(n) { if (!isFinite(n)) return String(n); return String(+n.toPrecision(15)); }
function bool(v) {
  if (isErr(v)) throw v;
  if (isArr(v)) v = v[0] && isArr(v[0]) ? v[0][0] : v[0];
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v === null || v === undefined || v === '') return false;
  const s = String(v).toUpperCase();
  if (s === 'TRUE') return true; if (s === 'FALSE') return false;
  err(E.VAL);
}
const flat = (v) => isArr(v) ? v.flat(Infinity) : [v];
/** numbers for aggregate functions: ranges ignore text/bool/blank, direct args are coerced */
function nums(args) {
  const o = [];
  for (const a of args) {
    if (isArr(a)) for (const x of a.flat(Infinity)) { if (isErr(x)) throw x; if (typeof x === 'number') o.push(x); }
    else if (a === null || a === undefined) continue;
    else o.push(num(a));
  }
  return o;
}
const cmpVals = (a, b) => {
  if (a === null || a === undefined) a = typeof b === 'string' ? '' : (typeof b === 'boolean' ? false : 0);
  if (b === null || b === undefined) b = typeof a === 'string' ? '' : (typeof a === 'boolean' ? false : 0);
  const rank = x => typeof x === 'number' ? 0 : typeof x === 'string' ? 1 : 2;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); }
  return a < b ? -1 : a > b ? 1 : 0;
};

/** criteria matcher for COUNTIF & friends */
function critFn(c) {
  let op = '=', val = c;
  if (typeof c === 'string') {
    const m = /^(<=|>=|<>|=|<|>)(.*)$/.exec(c);
    if (m) { op = m[1]; val = m[2]; }
  }
  const asNum = (typeof val === 'number') ? val : (val !== '' && !isNaN(val) ? parseFloat(val) : null);
  return (x) => {
    if (isErr(x)) return false;
    if (asNum !== null) {
      const xn = typeof x === 'number' ? x : (typeof x === 'string' && x.trim() !== '' && !isNaN(x) ? parseFloat(x) : null);
      if (xn === null) return op === '<>';
      return op === '=' ? xn === asNum : op === '<>' ? xn !== asNum : op === '<' ? xn < asNum : op === '>' ? xn > asNum : op === '<=' ? xn <= asNum : xn >= asNum;
    }
    const xs = x === null || x === undefined ? '' : (typeof x === 'boolean' ? (x ? 'TRUE' : 'FALSE') : String(x));
    const vs = String(val);
    if (op === '=' || op === '<>') {
      let hit;
      if (/[*?]/.test(vs)) hit = new RegExp('^' + vs.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i').test(xs);
      else hit = xs.toLowerCase() === vs.toLowerCase();
      return op === '=' ? hit : !hit;
    }
    const d = xs.toLowerCase().localeCompare(vs.toLowerCase());
    return op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0;
  };
}

/* ---------- number formatting ---------- */
function groupInt(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function fmtFixed(n, dec, comma) {
  let s = Math.abs(n).toFixed(dec);
  if (comma) { const [i, d] = s.split('.'); s = groupInt(i) + (d ? '.' + d : ''); }
  return s;
}
const pad2 = n => String(n).padStart(2, '0');
function formatDate(n, pattern) {
  const d = fromSerial(n);
  const Y = d.getUTCFullYear(), M = d.getUTCMonth(), D = d.getUTCDate(), W = d.getUTCDay();
  const hh = d.getUTCHours(), mm = d.getUTCMinutes(), ss = d.getUTCSeconds();
  const h12 = hh % 12 || 12;
  return pattern.replace(/yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|AM\/PM/g, t => ({
    yyyy: Y, yy: String(Y).slice(2), mmmm: MONTHS[M], mmm: MONTHS[M].slice(0, 3), mm: pad2(M + 1), m: M + 1,
    dddd: DAYS[W], ddd: DAYS[W].slice(0, 3), dd: pad2(D), d: D, hh: pad2(/AM\/PM/.test(pattern) ? h12 : hh), h: /AM\/PM/.test(pattern) ? h12 : hh,
    ss: pad2(ss), 'AM/PM': hh < 12 ? 'AM' : 'PM'
  }[t]));
}
/** Excel-style TEXT() / number-format-string formatter */
function formatPattern(v, f) {
  if (typeof v !== 'number') return str(v);
  if (/[ymdhs]/i.test(f.replace(/"[^"]*"/g, '')) && !/^[#0,.%$\s-]+$/.test(f)) {
    let p = f.replace(/(h+):mm/gi, (_, h) => h + ':mm').replace(/Y/g, 'y').replace(/D/g, 'd').replace(/H/g, 'h').replace(/S/g, 's');
    p = p.replace(/(h+|hh):m{1,2}/g, (x) => x.replace(/m+/, 'MI')).replace(/:s/g, ':s');
    let out = formatDate(v, p.replace(/MI/g, 'mm')); return out;
  }
  let pct = /%/.test(f), x = pct ? v * 100 : v;
  const dec = (f.split('.')[1] || '').replace(/[^0#]/g, '').length;
  const comma = /,/.test(f.replace(/"[^"]*"/g, ''));
  const prefix = (/^[^#0,.]*/.exec(f) || [''])[0].replace(/"/g, '');
  const suffix = (/[^#0,.%]*%?$/.exec(f) || [''])[0].replace(/"/g, '').replace(/%$/, '');
  let body = fmtFixed(x, dec, comma);
  const minInt = ((f.split('.')[0] || '').match(/0/g) || []).length;
  if (minInt > 1) { const [i, d] = body.split('.'); body = i.padStart(minInt, '0') + (d ? '.' + d : ''); }
  return (x < 0 ? '-' : '') + prefix + body + (pct ? '%' : '') + suffix;
}

/** Display formatting driven by a cell style (nf = number-format key, dec = decimals) */
function formatValue(v, st) {
  st = st || {};
  if (isErr(v)) return v.e;
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return st.nf === 'text' || true ? v : v;
  const nf = st.nf || 'general', dec = st.dec;
  switch (nf) {
    case 'number': return (v < 0 ? '-' : '') + fmtFixed(v, dec ?? 2, st.comma !== false);
    case 'currency': return (v < 0 ? '-' : '') + (st.cur || '$') + fmtFixed(v, dec ?? 2, true);
    case 'accounting': return (st.cur || '$') + ' ' + (v < 0 ? '(' + fmtFixed(v, dec ?? 2, true) + ')' : fmtFixed(v, dec ?? 2, true) + ' ');
    case 'percent': return (v < 0 ? '-' : '') + fmtFixed(v * 100, dec ?? 2, false) + '%';
    case 'sci': return v.toExponential(dec ?? 2).replace('e', 'E').replace(/E([+-])(\d)$/, 'E$10$2');
    case 'date': return formatDate(v, st.dfmt || 'yyyy-mm-dd');
    case 'time': return formatDate(v, st.dfmt || 'hh:mm:ss');
    case 'datetime': return formatDate(v, 'yyyy-mm-dd hh:mm');
    case 'fraction': { const w = Math.trunc(v), fr = Math.abs(v - w); if (!fr) return String(w); let best = [0, 1], err0 = 1; for (let d = 1; d <= 99; d++) { const n = Math.round(fr * d); const e = Math.abs(fr - n / d); if (e < err0 - 1e-12) { err0 = e; best = [n, d]; } } return (w ? w + ' ' : '') + best[0] + '/' + best[1]; }
    case 'custom': return st.fmt ? formatPattern(v, st.fmt) : numToStr(v);
    case 'text': return numToStr(v);
    default: {
      if (dec !== undefined) return fmtFixed(v, dec, false).replace(/^/, v < 0 ? '-' : '');
      if (Math.abs(v) >= 1e11 || (Math.abs(v) < 1e-9 && v !== 0)) return v.toExponential(5).replace('e', 'E');
      return numToStr(+v.toPrecision(11));
    }
  }
}

/* ---------- literal parsing for user input ---------- */
function parseLiteral(s) {
  if (s === '' || s === null || s === undefined) return { v: null };
  const t = String(s).trim();
  if (/^(true|false)$/i.test(t)) return { v: t.toUpperCase() === 'TRUE' };
  if (t !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return { v: parseFloat(t) };
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return { v: parseFloat(t.replace(/,/g, '')), nf: 'number', dec: (t.split('.')[1] || '').length };
  if (/^[-+]?(\d+\.?\d*|\.\d+)%$/.test(t)) return { v: parseFloat(t) / 100, nf: 'percent', dec: (t.split('.')[1] || '').replace('%', '').length };
  let m = /^(-?)\$\s?(\d[\d,]*\.?\d*)$/.exec(t);
  if (m) return { v: (m[1] ? -1 : 1) * parseFloat(m[2].replace(/,/g, '')), nf: 'currency', dec: (m[2].split('.')[1] || '').length };
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return { v: dateSerial(+m[1], +m[2], +m[3]), nf: 'date' };
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m && +m[1] >= 1 && +m[1] <= 12) return { v: dateSerial(+m[3], +m[1], +m[2]), nf: 'date', dfmt: 'mm/dd/yyyy' };
  m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t);
  if (m && +m[1] < 24 && +m[2] < 60) return { v: (+m[1] * 3600 + +m[2] * 60 + (+m[3] || 0)) / 86400, nf: 'time' };
  return { v: String(s) };
}

/* ---------- financial helpers ---------- */
function pmt(rate, n, pv, fv = 0, type = 0) { if (rate === 0) return -(pv + fv) / n; const k = Math.pow(1 + rate, n); return -(rate * (pv * k + fv)) / ((1 + rate * type) * (k - 1)); }
function fvf(rate, n, p, pv = 0, type = 0) { if (rate === 0) return -(pv + p * n); const k = Math.pow(1 + rate, n); return -(pv * k + p * (1 + rate * type) * (k - 1) / rate); }
function pvf(rate, n, p, fv = 0, type = 0) { if (rate === 0) return -(fv + p * n); const k = Math.pow(1 + rate, n); return -(fv + p * (1 + rate * type) * (k - 1) / rate) / k; }
function irr(cfs, guess = 0.1) {
  let r = guess;
  for (let i = 0; i < 100; i++) {
    let f = 0, d = 0;
    cfs.forEach((c, t) => { f += c / Math.pow(1 + r, t); d -= t * c / Math.pow(1 + r, t + 1); });
    if (Math.abs(d) < 1e-12) break;
    const nr = r - f / d; if (Math.abs(nr - r) < 1e-10) return nr; r = nr;
  }
  err(E.NUM);
}
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const fact = n => { n = Math.floor(n); if (n < 0) err(E.NUM); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };

/* ---------- function library ---------- */
const F = {};   // eager functions: (args evaluated)
const L = {};   // lazy functions: (nodes, ctx)

// math
F.SUM = a => nums(a).reduce((x, y) => x + y, 0);
F.AVERAGE = a => { const n = nums(a); if (!n.length) err(E.DIV); return n.reduce((x, y) => x + y, 0) / n.length; };
F.MIN = a => { const n = nums(a); return n.length ? Math.min(...n) : 0; };
F.MAX = a => { const n = nums(a); return n.length ? Math.max(...n) : 0; };
F.PRODUCT = a => nums(a).reduce((x, y) => x * y, 1);
F.COUNT = a => { let c = 0; for (const x of a) { if (isArr(x)) c += x.flat(Infinity).filter(v => typeof v === 'number').length; else if (x !== null && !isNaN(num2(x))) c++; } return c; };
function num2(x) { try { return num(x); } catch (e) { return NaN; } }
F.COUNTA = a => a.reduce((c, x) => c + (isArr(x) ? x.flat(Infinity).filter(v => v !== null && v !== '').length : (x === null ? 0 : 1)), 0);
F.COUNTBLANK = a => flat(a[0]).filter(v => v === null || v === '').length;
F.ABS = a => Math.abs(num(a[0]));
F.SQRT = a => { const x = num(a[0]); if (x < 0) err(E.NUM); return Math.sqrt(x); };
F.POWER = a => { const r = Math.pow(num(a[0]), num(a[1])); if (isNaN(r)) err(E.NUM); return r; };
F.EXP = a => Math.exp(num(a[0]));
F.LN = a => { const x = num(a[0]); if (x <= 0) err(E.NUM); return Math.log(x); };
F.LOG = a => { const x = num(a[0]); if (x <= 0) err(E.NUM); return Math.log(x) / Math.log(a[1] === undefined ? 10 : num(a[1])); };
F.LOG10 = a => { const x = num(a[0]); if (x <= 0) err(E.NUM); return Math.log10(x); };
F.PI = () => Math.PI;
F.SIN = a => Math.sin(num(a[0])); F.COS = a => Math.cos(num(a[0])); F.TAN = a => Math.tan(num(a[0]));
F.ASIN = a => { const r = Math.asin(num(a[0])); if (isNaN(r)) err(E.NUM); return r; };
F.ACOS = a => { const r = Math.acos(num(a[0])); if (isNaN(r)) err(E.NUM); return r; };
F.ATAN = a => Math.atan(num(a[0])); F.ATAN2 = a => Math.atan2(num(a[1]), num(a[0]));
F.SINH = a => Math.sinh(num(a[0])); F.COSH = a => Math.cosh(num(a[0])); F.TANH = a => Math.tanh(num(a[0]));
F.DEGREES = a => num(a[0]) * 180 / Math.PI; F.RADIANS = a => num(a[0]) * Math.PI / 180;
const rnd = (x, d, fn) => { const k = Math.pow(10, d); return fn(x * k + (fn === Math.round ? Math.sign(x) * 1e-12 : 0)) / k; };
F.ROUND = a => { const x = num(a[0]), d = a[1] === undefined ? 0 : num(a[1]); const k = Math.pow(10, d); return Math.sign(x) * Math.round(Math.abs(x) * k + 1e-9) / k; };
F.ROUNDUP = a => { const x = num(a[0]), d = a[1] === undefined ? 0 : num(a[1]); const k = Math.pow(10, d); return Math.sign(x) * Math.ceil(Math.abs(x) * k - 1e-9) / k; };
F.ROUNDDOWN = a => { const x = num(a[0]), d = a[1] === undefined ? 0 : num(a[1]); const k = Math.pow(10, d); return Math.sign(x) * Math.floor(Math.abs(x) * k + 1e-9) / k; };
F.TRUNC = F.ROUNDDOWN;
F.INT = a => Math.floor(num(a[0]));
F.MOD = a => { const n = num(a[0]), d = num(a[1]); if (d === 0) err(E.DIV); return n - d * Math.floor(n / d); };
F.QUOTIENT = a => { const d = num(a[1]); if (d === 0) err(E.DIV); return Math.trunc(num(a[0]) / d); };
F.SIGN = a => Math.sign(num(a[0]));
F.CEILING = a => { const s = a[1] === undefined ? 1 : num(a[1]); return s === 0 ? 0 : Math.ceil(num(a[0]) / s) * s; };
F.FLOOR = a => { const s = a[1] === undefined ? 1 : num(a[1]); return s === 0 ? 0 : Math.floor(num(a[0]) / s) * s; };
F.MROUND = a => { const m = num(a[1]); return m === 0 ? 0 : Math.round(num(a[0]) / m) * m; };
F.EVEN = a => { const x = num(a[0]); const r = Math.ceil(Math.abs(x) / 2) * 2; return x < 0 ? -r : r; };
F.ODD = a => { const x = num(a[0]); let r = Math.ceil(Math.abs(x)); if (r % 2 === 0) r++; return x < 0 ? -r : r; };
F.RAND = () => Math.random();
F.RANDBETWEEN = a => { const lo = Math.ceil(num(a[0])), hi = Math.floor(num(a[1])); return lo + Math.floor(Math.random() * (hi - lo + 1)); };
F.FACT = a => fact(num(a[0]));
F.COMBIN = a => fact(num(a[0])) / (fact(num(a[1])) * fact(num(a[0]) - num(a[1])));
F.PERMUT = a => fact(num(a[0])) / fact(num(a[0]) - num(a[1]));
F.GCD = a => nums(a).reduce((x, y) => gcd(Math.abs(x), Math.abs(y)));
F.LCM = a => nums(a).reduce((x, y) => Math.abs(x * y) / gcd(Math.abs(x), Math.abs(y)));
F.SUMSQ = a => nums(a).reduce((s, x) => s + x * x, 0);
F.SUMPRODUCT = a => {
  const arrs = a.map(x => flat(x).map(v => typeof v === 'number' ? v : (typeof v === 'boolean' ? (v ? 1 : 0) : 0)));
  const n = arrs[0].length; if (arrs.some(x => x.length !== n)) err(E.VAL);
  let s = 0; for (let i = 0; i < n; i++) s += arrs.reduce((p, x) => p * x[i], 1); return s;
};
F.SUBTOTAL = a => { const f = num(a[0]) % 100; const m = { 1: 'AVERAGE', 2: 'COUNT', 3: 'COUNTA', 4: 'MAX', 5: 'MIN', 6: 'PRODUCT', 7: 'STDEV', 8: 'STDEV.P', 9: 'SUM', 10: 'VAR', 11: 'VAR.P' }[f]; if (!m) err(E.VAL); return F[m](a.slice(1)); };

// statistics
F.MEDIAN = a => { const n = nums(a).sort((x, y) => x - y); if (!n.length) err(E.NUM); const h = n.length >> 1; return n.length % 2 ? n[h] : (n[h - 1] + n[h]) / 2; };
F.MODE = a => { const n = nums(a), c = new Map(); n.forEach(x => c.set(x, (c.get(x) || 0) + 1)); let b = null, bc = 1; for (const [k, v] of c) if (v > bc) { b = k; bc = v; } if (b === null) err(E.NA); return b; };
const variance = (n, p) => { if (n.length < (p ? 1 : 2)) err(E.DIV); const m = n.reduce((x, y) => x + y, 0) / n.length; return n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - (p ? 0 : 1)); };
F.VAR = F['VAR.S'] = a => variance(nums(a), false); F['VAR.P'] = F.VARP = a => variance(nums(a), true);
F.STDEV = F['STDEV.S'] = a => Math.sqrt(variance(nums(a), false)); F['STDEV.P'] = F.STDEVP = a => Math.sqrt(variance(nums(a), true));
F.LARGE = a => { const n = nums([a[0]]).sort((x, y) => y - x), k = num(a[1]); if (k < 1 || k > n.length) err(E.NUM); return n[k - 1]; };
F.SMALL = a => { const n = nums([a[0]]).sort((x, y) => x - y), k = num(a[1]); if (k < 1 || k > n.length) err(E.NUM); return n[k - 1]; };
F.RANK = a => { const x = num(a[0]), n = nums([a[1]]), asc = a[2] !== undefined && num(a[2]) !== 0; if (!n.includes(x)) err(E.NA); return 1 + n.filter(v => asc ? v < x : v > x).length; };
F.PERCENTILE = a => { const n = nums([a[0]]).sort((x, y) => x - y), k = num(a[1]); if (k < 0 || k > 1 || !n.length) err(E.NUM); const p = k * (n.length - 1), lo = Math.floor(p), hi = Math.ceil(p); return n[lo] + (n[hi] - n[lo]) * (p - lo); };
F.QUARTILE = a => F.PERCENTILE([a[0], num(a[1]) / 4]);
F.AVEDEV = a => { const n = nums(a), m = n.reduce((x, y) => x + y, 0) / n.length; return n.reduce((s, x) => s + Math.abs(x - m), 0) / n.length; };
F.GEOMEAN = a => { const n = nums(a); return Math.exp(n.reduce((s, x) => s + Math.log(x), 0) / n.length); };
const pairs = a => { const x = flat(a[0]), y = flat(a[1]), P = []; for (let i = 0; i < Math.min(x.length, y.length); i++) if (typeof x[i] === 'number' && typeof y[i] === 'number') P.push([x[i], y[i]]); return P; };
F.CORREL = F.PEARSON = a => { const P = pairs(a), n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n; let sxy = 0, sxx = 0, syy = 0; for (const [x, y] of P) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; } if (!sxx || !syy) err(E.DIV); return sxy / Math.sqrt(sxx * syy); };
const lin = a => { const P = pairs([a[1], a[0]]), n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n; let sxy = 0, sxx = 0; for (const [x, y] of P) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; } if (!sxx) err(E.DIV); const b = sxy / sxx; return { b, a: my - b * mx }; };
F.SLOPE = a => lin(a).b; F.INTERCEPT = a => lin(a).a;
F.FORECAST = a => { const l = lin([a[1], a[2]]); return l.a + l.b * num(a[0]); };
F.RSQ = a => F.CORREL(a) ** 2;

// logical
L.IF = (n, c) => { const t = bool(c.ev(n[0])); const b = t ? n[1] : n[2]; return b === undefined ? (t ? true : false) : (b.t === 'empty' ? 0 : c.ev(b)); };
L.IFS = (n, c) => { for (let i = 0; i < n.length; i += 2) if (bool(c.ev(n[i]))) return c.ev(n[i + 1]); err(E.NA); };
L.IFERROR = (n, c) => { try { const v = c.ev(n[0]); if (isErr(v)) throw v; return v; } catch (e) { if (e instanceof XErr) return c.ev(n[1]); throw e; } };
L.IFNA = (n, c) => { try { const v = c.ev(n[0]); if (isErr(v)) throw v; return v; } catch (e) { if (e instanceof XErr && e.e === E.NA) return c.ev(n[1]); throw e; } };
L.AND = (n, c) => n.every(x => flat(c.ev(x)).filter(v => v !== null && v !== '').every(v => bool(v)));
L.OR = (n, c) => n.some(x => flat(c.ev(x)).filter(v => v !== null && v !== '').some(v => bool(v)));
F.NOT = a => !bool(a[0]);
F.XOR = a => flat(a).filter(v => v !== null).reduce((s, v) => s ^ (bool(v) ? 1 : 0), 0) === 1;
F.TRUE = () => true; F.FALSE = () => false;
L.SWITCH = (n, c) => { const v = c.ev(n[0]); for (let i = 1; i + 1 < n.length; i += 2) if (cmpVals(v, c.ev(n[i])) === 0) return c.ev(n[i + 1]); if (n.length % 2 === 0) return c.ev(n[n.length - 1]); err(E.NA); };
L.CHOOSE = (n, c) => { const i = Math.floor(num(c.ev(n[0]))); if (i < 1 || i >= n.length) err(E.VAL); return c.ev(n[i]); };
const isErrSafe = (n, c) => { try { return isErr(c.ev(n[0])); } catch (e) { if (e instanceof XErr) return true; throw e; } };
L.ISERROR = (n, c) => isErrSafe(n, c);
L.ISERR = (n, c) => { try { const v = c.ev(n[0]); return isErr(v) && v.e !== E.NA; } catch (e) { if (e instanceof XErr) return e.e !== E.NA; throw e; } };
L.ISNA = (n, c) => { try { const v = c.ev(n[0]); return isErr(v) && v.e === E.NA; } catch (e) { if (e instanceof XErr) return e.e === E.NA; throw e; } };
F.NA = () => err(E.NA);
const one = v => isArr(v) ? (isArr(v[0]) ? v[0][0] : v[0]) : v;
F.ISNUMBER = a => typeof one(a[0]) === 'number'; F.ISTEXT = a => typeof one(a[0]) === 'string' && one(a[0]) !== '';
F.ISBLANK = a => one(a[0]) === null; F.ISLOGICAL = a => typeof one(a[0]) === 'boolean';
F.ISEVEN = a => Math.floor(num(a[0])) % 2 === 0; F.ISODD = a => Math.abs(Math.floor(num(a[0]))) % 2 === 1;
F.ISNONTEXT = a => typeof one(a[0]) !== 'string';
F.N = a => { const v = one(a[0]); return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : 0; };
F.T = a => { const v = one(a[0]); return typeof v === 'string' ? v : ''; };
F.TYPE = a => { const v = one(a[0]); return typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : typeof v === 'boolean' ? 4 : 1; };

// text
F.LEN = a => str(a[0]).length;
F.LEFT = a => str(a[0]).slice(0, a[1] === undefined ? 1 : Math.max(0, num(a[1])));
F.RIGHT = a => { const s = str(a[0]), n = a[1] === undefined ? 1 : Math.max(0, num(a[1])); return n === 0 ? '' : s.slice(-n); };
F.MID = a => { const s = str(a[0]), st = num(a[1]), n = num(a[2]); if (st < 1 || n < 0) err(E.VAL); return s.substr(st - 1, n); };
F.UPPER = a => str(a[0]).toUpperCase(); F.LOWER = a => str(a[0]).toLowerCase();
F.PROPER = a => str(a[0]).toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_, p, l) => p + l.toUpperCase());
F.TRIM = a => str(a[0]).trim().replace(/\s+/g, ' ');
F.CLEAN = a => str(a[0]).replace(/[\x00-\x1f]/g, '');
F.CONCAT = a => flat(a).map(str).join(''); F.CONCATENATE = F.CONCAT;
F.TEXTJOIN = a => { const d = str(a[0]), skip = bool(a[1]); let p = flat(a.slice(2)).map(v => v === null ? '' : str(v)); if (skip) p = p.filter(x => x !== ''); return p.join(d); };
F.FIND = a => { const i = str(a[1]).indexOf(str(a[0]), a[2] === undefined ? 0 : num(a[2]) - 1); if (i < 0) err(E.VAL); return i + 1; };
F.SEARCH = a => { const pat = str(a[0]).toLowerCase(); const s = str(a[1]).toLowerCase(); let i; if (/[*?]/.test(pat)) { const m = new RegExp(pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')).exec(s.slice(a[2] === undefined ? 0 : num(a[2]) - 1)); i = m ? m.index + (a[2] === undefined ? 0 : num(a[2]) - 1) : -1; } else i = s.indexOf(pat, a[2] === undefined ? 0 : num(a[2]) - 1); if (i < 0) err(E.VAL); return i + 1; };
F.SUBSTITUTE = a => { const s = str(a[0]), o = str(a[1]), n = str(a[2]); if (o === '') return s; if (a[3] === undefined) return s.split(o).join(n); let k = 0, t = num(a[3]); return s.split(o).reduce((acc, part, i) => i === 0 ? part : acc + (++k === t ? n : o) + part, ''); };
F.REPLACE = a => { const s = str(a[0]), st = num(a[1]) - 1; return s.slice(0, st) + str(a[3]) + s.slice(st + num(a[2])); };
F.REPT = a => str(a[0]).repeat(Math.max(0, num(a[1])));
F.EXACT = a => str(a[0]) === str(a[1]);
F.CHAR = a => String.fromCharCode(num(a[0])); F.CODE = a => str(a[0]).charCodeAt(0);
F.UNICHAR = F.CHAR; F.UNICODE = F.CODE;
F.VALUE = a => { const v = one(a[0]); if (typeof v === 'number') return v; const p = parseLiteral(str(v)); if (typeof p.v !== 'number') err(E.VAL); return p.v; };
F.TEXT = a => formatPattern(typeof one(a[0]) === 'number' ? one(a[0]) : (() => { try { return num(a[0]); } catch (e) { return str(a[0]); } })(), str(a[1]));
F.NUMBERVALUE = F.VALUE;
F.REVERSE = a => str(a[0]).split('').reverse().join('');
F.TEXTBEFORE = a => { const s = str(a[0]), d = str(a[1]), i = s.indexOf(d); if (i < 0) err(E.NA); return s.slice(0, i); };
F.TEXTAFTER = a => { const s = str(a[0]), d = str(a[1]), i = s.indexOf(d); if (i < 0) err(E.NA); return s.slice(i + d.length); };

// date & time
F.TODAY = () => Math.floor(toSerial(new Date()));
F.NOW = () => toSerial(new Date());
F.DATE = a => { let y = num(a[0]), m = num(a[1]), d = num(a[2]); if (y < 100) y += 1900; return (Date.UTC(y, m - 1, d) - EPOCH) / DAY; };
F.TIME = a => (num(a[0]) * 3600 + num(a[1]) * 60 + num(a[2])) / 86400;
F.YEAR = a => fromSerial(num(a[0])).getUTCFullYear(); F.MONTH = a => fromSerial(num(a[0])).getUTCMonth() + 1; F.DAY = a => fromSerial(num(a[0])).getUTCDate();
F.HOUR = a => fromSerial(num(a[0])).getUTCHours(); F.MINUTE = a => fromSerial(num(a[0])).getUTCMinutes(); F.SECOND = a => fromSerial(num(a[0])).getUTCSeconds();
F.WEEKDAY = a => { const w = fromSerial(num(a[0])).getUTCDay(); const t = a[1] === undefined ? 1 : num(a[1]); return t === 2 ? (w + 6) % 7 + 1 : t === 3 ? (w + 6) % 7 : w + 1; };
F.WEEKNUM = a => { const d = fromSerial(num(a[0])); const j = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return Math.floor(((d - j) / DAY + j.getUTCDay()) / 7) + 1; };
F.DAYS = a => Math.floor(num(a[0])) - Math.floor(num(a[1]));
F.EDATE = a => { const d = fromSerial(num(a[0])); return dateSerial(d.getUTCFullYear(), d.getUTCMonth() + 1 + num(a[1]), d.getUTCDate()); };
F.EOMONTH = a => { const d = fromSerial(num(a[0])); return dateSerial(d.getUTCFullYear(), d.getUTCMonth() + 2 + num(a[1]), 0); };
F.DATEVALUE = a => { const p = parseLiteral(str(a[0])); if (p.nf !== 'date') err(E.VAL); return p.v; };
F.TIMEVALUE = a => { const p = parseLiteral(str(a[0])); if (p.nf !== 'time') err(E.VAL); return p.v; };
F.DATEDIF = a => { const s = fromSerial(num(a[0])), e = fromSerial(num(a[1])), u = str(a[2]).toUpperCase(); if (e < s) err(E.NUM); let m = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + e.getUTCMonth() - s.getUTCMonth(); if (e.getUTCDate() < s.getUTCDate()) m--; return u === 'D' ? Math.floor((e - s) / DAY) : u === 'M' ? m : u === 'Y' ? Math.floor(m / 12) : u === 'YM' ? m % 12 : err(E.NUM); };
F.NETWORKDAYS = a => { let s = Math.floor(num(a[0])), e = Math.floor(num(a[1])), c = 0, sg = s <= e ? 1 : -1; for (let d = s; sg > 0 ? d <= e : d >= e; d += sg) { const w = fromSerial(d).getUTCDay(); if (w !== 0 && w !== 6) c++; } return c * sg; };
F.WORKDAY = a => { let d = Math.floor(num(a[0])), n = num(a[1]); const sg = n < 0 ? -1 : 1; while (n !== 0) { d += sg; const w = fromSerial(d).getUTCDay(); if (w !== 0 && w !== 6) n -= sg; } return d; };
F.YEARFRAC = a => Math.abs(num(a[1]) - num(a[0])) / 365.25;

// lookup & reference
F.VLOOKUP = a => {
  const v = one(a[0]), t = a[1], col = num(a[2]), approx = a[3] === undefined ? true : bool(a[3]);
  if (!isArr(t)) err(E.VAL); if (col < 1 || col > t[0].length) err(E.REF);
  if (!approx) { for (const row of t) if (cmpVals(row[0], v) === 0 && row[0] !== null) return row[col - 1]; err(E.NA); }
  let best = -1; for (let i = 0; i < t.length; i++) { if (cmpVals(t[i][0], v) <= 0 && t[i][0] !== null) best = i; else if (cmpVals(t[i][0], v) > 0) break; }
  if (best < 0) err(E.NA); return t[best][col - 1];
};
F.HLOOKUP = a => {
  const v = one(a[0]), t = a[1], row = num(a[2]), approx = a[3] === undefined ? true : bool(a[3]);
  if (!isArr(t)) err(E.VAL); if (row < 1 || row > t.length) err(E.REF);
  if (!approx) { for (let j = 0; j < t[0].length; j++) if (cmpVals(t[0][j], v) === 0 && t[0][j] !== null) return t[row - 1][j]; err(E.NA); }
  let best = -1; for (let j = 0; j < t[0].length; j++) { if (cmpVals(t[0][j], v) <= 0 && t[0][j] !== null) best = j; else if (cmpVals(t[0][j], v) > 0) break; }
  if (best < 0) err(E.NA); return t[row - 1][best];
};
F.MATCH = a => {
  const v = one(a[0]), arr = flat(a[1]), t = a[2] === undefined ? 1 : num(a[2]);
  if (t === 0) { const wild = typeof v === 'string' && /[*?]/.test(v); const f = wild ? critFn(v) : (x => cmpVals(x, v) === 0 && x !== null); const i = arr.findIndex(f); if (i < 0) err(E.NA); return i + 1; }
  let best = -1;
  for (let i = 0; i < arr.length; i++) { const c = cmpVals(arr[i], v); if (t > 0 ? c <= 0 : c >= 0) best = i; else break; }
  if (best < 0) err(E.NA); return best + 1;
};
F.XMATCH = a => F.MATCH([a[0], a[1], a[2] === undefined ? 0 : a[2]]);
F.INDEX = a => {
  const t = a[0]; if (!isArr(t)) return t;
  let r = a[1] === undefined ? 0 : num(a[1]), c = a[2] === undefined ? 0 : num(a[2]);
  if (t.length === 1 && a[2] === undefined) { c = r; r = 1; }
  if (r < 0 || c < 0 || r > t.length || c > t[0].length) err(E.REF);
  if (r === 0 && c === 0) return t;
  if (r === 0) return t.map(row => [row[c - 1]]);
  if (c === 0) return [t[r - 1]];
  return t[r - 1][c - 1];
};
F.LOOKUP = a => { const v = one(a[0]), lv = flat(a[1]), rv = a[2] ? flat(a[2]) : lv; let best = -1; for (let i = 0; i < lv.length; i++) if (lv[i] !== null && cmpVals(lv[i], v) <= 0) best = i; if (best < 0) err(E.NA); return rv[best]; };
F.XLOOKUP = a => {
  const v = one(a[0]), look = flat(a[1]), ret = a[2], mode = a[5] === undefined ? 0 : num(a[5]);
  let i = -1;
  if (mode === 0) i = look.findIndex(x => x !== null && cmpVals(x, v) === 0);
  else if (mode === -1 || mode === 1) { let bi = -1, bv = null; look.forEach((x, k) => { const c = cmpVals(x, v); if (x !== null && (mode === -1 ? c <= 0 : c >= 0) && (bv === null || (mode === -1 ? cmpVals(x, bv) > 0 : cmpVals(x, bv) < 0))) { bi = k; bv = x; } }); i = bi; }
  else if (mode === 2) { const f = critFn(v); i = look.findIndex(f); }
  if (i < 0) { if (a[3] !== undefined && a[3] !== null) return a[3]; err(E.NA); }
  const rv = isArr(ret) ? (ret.length === 1 ? ret[0] : ret.map(r => r[0])) : [ret];
  return rv[i];
};
F.TRANSPOSE = a => { const t = a[0]; if (!isArr(t)) return t; return t[0].map((_, j) => t.map(r => r[j])); };
F.UNIQUE = a => { const seen = new Set(), o = []; for (const x of flat(a[0])) { const k = typeof x + ':' + x; if (!seen.has(k)) { seen.add(k); o.push([x]); } } return o; };
F.SORT = a => { const t = isArr(a[0]) ? a[0] : [[a[0]]]; const col = (a[1] === undefined ? 1 : num(a[1])) - 1, dir = a[2] === undefined ? 1 : num(a[2]); return t.slice().sort((x, y) => dir * cmpVals(x[col], y[col])); };
F.SEQUENCE = a => { const r = num(a[0]), c = a[1] === undefined ? 1 : num(a[1]), s = a[2] === undefined ? 1 : num(a[2]), st = a[3] === undefined ? 1 : num(a[3]); const o = []; let k = s; for (let i = 0; i < r; i++) { const row = []; for (let j = 0; j < c; j++) { row.push(k); k += st; } o.push(row); } return o; };
F.ROW = (a, c) => a[0] === undefined ? c.cur.r + 1 : (c.lastRef ? c.lastRef.r1 + 1 : err(E.VAL));
F.COLUMN = (a, c) => a[0] === undefined ? c.cur.c + 1 : (c.lastRef ? c.lastRef.c1 + 1 : err(E.VAL));
F.ROWS = a => isArr(a[0]) ? a[0].length : 1; F.COLUMNS = a => isArr(a[0]) ? a[0][0].length : 1;
F.ADDRESS = a => { const abs = a[2] === undefined ? 1 : num(a[2]); const s = (abs === 1 || abs === 3 ? '$' : '') + colName(num(a[1]) - 1) + (abs === 1 || abs === 2 ? '$' : '') + num(a[0]); return a[4] ? str(a[4]) + '!' + s : s; };
L.INDIRECT = (n, c) => { const s = str(c.ev(n[0])); const m = /^(?:(?:'([^']+)'|([^!']+))!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?$/.exec(s.trim()); if (!m) err(E.REF); const sh = m[1] || m[2] || null; const A = parseAddr(m[3].replace(/\$/g, '')), B = m[4] ? parseAddr(m[4].replace(/\$/g, '')) : A; return c.range(sh, Math.min(A.r, B.r), Math.min(A.c, B.c), Math.max(A.r, B.r), Math.max(A.c, B.c), !m[4]); };
L.OFFSET = (n, c) => { const base = n[0]; if (base.t !== 'ref' && base.t !== 'range') err(E.VAL); const r0 = (base.t === 'ref' ? base.r : base.r1) + num(c.ev(n[1])), c0 = (base.t === 'ref' ? base.c : base.c1) + num(c.ev(n[2])); const h = n[3] ? num(c.ev(n[3])) : (base.t === 'ref' ? 1 : base.r2 - base.r1 + 1), w = n[4] ? num(c.ev(n[4])) : (base.t === 'ref' ? 1 : base.c2 - base.c1 + 1); if (r0 < 0 || c0 < 0) err(E.REF); return c.range(base.sheet, r0, c0, r0 + h - 1, c0 + w - 1, h === 1 && w === 1); };
F.AREAS = () => 1;

// conditional aggregates
function mask(pairsList, rows) { const keep = new Array(rows).fill(true); for (let i = 0; i < pairsList.length; i += 2) { const rng = flat(pairsList[i]), f = critFn(one(pairsList[i + 1])); if (rng.length !== rows) err(E.VAL); rng.forEach((x, k) => { if (!f(x)) keep[k] = false; }); } return keep; }
F.COUNTIF = a => flat(a[0]).filter(critFn(one(a[1]))).length;
F.COUNTIFS = a => { const n = flat(a[0]).length; return mask(a, n).filter(Boolean).length; };
F.SUMIF = a => { const rng = flat(a[0]), f = critFn(one(a[1])), sum = a[2] === undefined ? rng : flat(a[2]); let s = 0; rng.forEach((x, i) => { if (f(x) && typeof sum[i] === 'number') s += sum[i]; }); return s; };
F.SUMIFS = a => { const sum = flat(a[0]), k = mask(a.slice(1), sum.length); return sum.reduce((s, x, i) => s + (k[i] && typeof x === 'number' ? x : 0), 0); };
F.AVERAGEIF = a => { const rng = flat(a[0]), f = critFn(one(a[1])), avg = a[2] === undefined ? rng : flat(a[2]); const v = []; rng.forEach((x, i) => { if (f(x) && typeof avg[i] === 'number') v.push(avg[i]); }); if (!v.length) err(E.DIV); return v.reduce((x, y) => x + y, 0) / v.length; };
F.AVERAGEIFS = a => { const avg = flat(a[0]), k = mask(a.slice(1), avg.length); const v = avg.filter((x, i) => k[i] && typeof x === 'number'); if (!v.length) err(E.DIV); return v.reduce((x, y) => x + y, 0) / v.length; };
F.MAXIFS = a => { const r = flat(a[0]), k = mask(a.slice(1), r.length); const v = r.filter((x, i) => k[i] && typeof x === 'number'); return v.length ? Math.max(...v) : 0; };
F.MINIFS = a => { const r = flat(a[0]), k = mask(a.slice(1), r.length); const v = r.filter((x, i) => k[i] && typeof x === 'number'); return v.length ? Math.min(...v) : 0; };

// financial
F.PMT = a => pmt(num(a[0]), num(a[1]), num(a[2]), a[3] ? num(a[3]) : 0, a[4] ? num(a[4]) : 0);
F.FV = a => fvf(num(a[0]), num(a[1]), num(a[2]), a[3] ? num(a[3]) : 0, a[4] ? num(a[4]) : 0);
F.PV = a => pvf(num(a[0]), num(a[1]), num(a[2]), a[3] ? num(a[3]) : 0, a[4] ? num(a[4]) : 0);
F.NPER = a => { const r = num(a[0]), p = num(a[1]), pv = num(a[2]), fv = a[3] ? num(a[3]) : 0; if (r === 0) return -(pv + fv) / p; return Math.log((p - fv * r) / (p + pv * r)) / Math.log(1 + r); };
F.RATE = a => { const n = num(a[0]), p = num(a[1]), pv = num(a[2]), fv = a[3] ? num(a[3]) : 0; let r = 0.1; for (let i = 0; i < 100; i++) { const f = pvf(r, n, p, fv) - pv, h = 1e-6, d = (pvf(r + h, n, p, fv) - pvf(r, n, p, fv)) / h; if (!d) break; const nr = r - f / d; if (Math.abs(nr - r) < 1e-10) return nr; r = nr; } err(E.NUM); };
F.NPV = a => { const r = num(a[0]); return nums(a.slice(1)).reduce((s, c, i) => s + c / Math.pow(1 + r, i + 1), 0); };
F.IRR = a => irr(nums([a[0]]), a[1] === undefined ? 0.1 : num(a[1]));
F.SLN = a => (num(a[0]) - num(a[1])) / num(a[2]);
F.DB = a => { const c = num(a[0]), s = num(a[1]), l = num(a[2]), p = num(a[3]); const r = Math.round((1 - Math.pow(s / c, 1 / l)) * 1000) / 1000; let v = c, d = 0; for (let i = 1; i <= p; i++) { d = v * r; v -= d; } return d; };
F.IPMT = a => { const r = num(a[0]), per = num(a[1]), n = num(a[2]), pv = num(a[3]); const pay = pmt(r, n, pv); return fvf(r, per - 1, pay, pv) * r; };
F.PPMT = a => F.PMT([a[0], a[2], a[3]]) - F.IPMT(a);

// misc
F.CONVERT = a => { const v = num(a[0]), f = str(a[1]), t = str(a[2]); const u = { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, ft: 0.3048, in: 0.0254, yd: 0.9144, kg: 1, g: 0.001, lbm: 0.45359237, oz: 0.0283495 }; if (f === 'C' && t === 'F') return v * 9 / 5 + 32; if (f === 'F' && t === 'C') return (v - 32) * 5 / 9; if (f === 'C' && t === 'K') return v + 273.15; if (f === 'K' && t === 'C') return v - 273.15; if (!u[f] || !u[t]) err(E.NA); return v * u[f] / u[t]; };
F.BIN2DEC = a => parseInt(str(a[0]), 2); F.DEC2BIN = a => num(a[0]).toString(2); F.HEX2DEC = a => parseInt(str(a[0]), 16); F.DEC2HEX = a => num(a[0]).toString(16).toUpperCase();
F.ROMAN = a => { let n = num(a[0]), s = ''; for (const [v, r] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { s += r; n -= v; } return s; };
F.NORM_DIST = F['NORM.DIST'] = a => { const x = num(a[0]), m = num(a[1]), s = num(a[2]), cum = bool(a[3]); const z = (x - m) / s; if (!cum) return Math.exp(-z * z / 2) / (s * Math.sqrt(2 * Math.PI)); const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
F.STANDARDIZE = a => (num(a[0]) - num(a[1])) / num(a[2]);
F.FORMULATEXT = (a, c) => c.lastRaw || err(E.NA);
F.HYPERLINK = a => a[1] !== undefined ? str(a[1]) : str(a[0]);
F.IMAGE = a => str(a[0]);
F.SPARKLINE = a => '\u0001' + (a[1] === undefined ? 'line' : str(a[1]).toLowerCase()) + ':' + flat(a[0]).filter(v => typeof v === 'number').join(',');
F.BITAND = a => num(a[0]) & num(a[1]); F.BITOR = a => num(a[0]) | num(a[1]); F.BITXOR = a => num(a[0]) ^ num(a[1]);
F.ISFORMULA = (a, c) => !!c.lastRaw;

const FUNC_NAMES = [...new Set([...Object.keys(F), ...Object.keys(L)])].sort();

/* ---------- calculator ---------- */
class Calc {
  constructor(wb) { this.wb = wb; this.cache = new Map(); this.asts = new Map(); this.stack = new Set(); this.volatile = false; }
  invalidate() { this.cache.clear(); }
  sheetIndex(name, cur) { if (name === null || name === undefined) return cur; const i = this.wb.sheets.findIndex(s => s.name.toLowerCase() === name.toLowerCase()); if (i < 0) err(E.REF); return i; }
  raw(si, r, c) { const s = this.wb.sheets[si]; const x = s && s.cells[r + ',' + c]; return x ? x.v : undefined; }
  usedRows(si) { let m = 0; for (const k in this.wb.sheets[si].cells) { const r = +k.split(',')[0]; if (r > m) m = r; } return m; }
  /** evaluated value of a cell */
  get(si, r, c) {
    const key = si + '|' + r + '|' + c;
    if (this.cache.has(key)) return this.cache.get(key);
    const raw = this.raw(si, r, c);
    let v;
    if (raw === undefined || raw === null || raw === '') v = null;
    else if (typeof raw === 'string' && raw[0] === '=' && raw.length > 1) {
      if (this.stack.has(key)) return new XErr(E.CIRC);
      this.stack.add(key);
      try {
        let ast = this.asts.get(raw);
        if (!ast) { ast = parse(raw.slice(1)); this.asts.set(raw, ast); }
        v = this.evalRoot(ast, si, r, c, raw);
        if (isArr(v)) v = v[0] && isArr(v[0]) ? v[0][0] : v[0];
        if (v === undefined) v = null;
      } catch (e) { if (e instanceof XErr) v = e; else if (e instanceof RangeError) v = new XErr(E.CIRC); else throw e; }
      finally { this.stack.delete(key); }
    } else if (typeof raw === 'number' || typeof raw === 'boolean') v = raw;
    else {
      const cell = this.wb.sheets[si].cells[r + ',' + c];
      const sty = typeof cell.s === 'number' ? (this.wb.styles || [])[cell.s] : cell.s;
      v = (sty && sty.nf === 'text') ? String(raw) : (raw[0] === "'" ? raw.slice(1) : parseLiteral(String(raw)).v);
    }
    this.cache.set(key, v);
    return v;
  }
  /** value of a cell that might hold an array result (for spill-free display) */
  evalRoot(ast, si, r, c, raw) {
    const self = this;
    const ctx = {
      cur: { r, c, si }, lastRaw: raw, lastRef: null,
      ev: (n) => self.ev(n, ctx, si),
      range: (sh, r1, c1, r2, c2, single) => self.rangeVal(self.sheetIndex(sh, si), r1, c1, r2, c2, single),
    };
    return this.ev(ast, ctx, si);
  }
  rangeVal(si, r1, c1, r2, c2, single) {
    if (r2 < 0) r2 = Math.max(this.usedRows(si), r1);
    if (single) return this.get(si, r1, c1);
    const out = [];
    for (let r = r1; r <= r2; r++) { const row = []; for (let c = c1; c <= c2; c++) row.push(this.get(si, r, c)); out.push(row); }
    return out;
  }
  ev(n, ctx, si) {
    switch (n.t) {
      case 'num': case 'str': case 'bool': return n.v;
      case 'empty': return null;
      case 'err': throw new XErr(n.v);
      case 'ref': { const s = this.sheetIndex(n.sheet, si); ctx.lastRef = { r1: n.r, c1: n.c }; const v = this.get(s, n.r, n.c); return v; }
      case 'range': { const s = this.sheetIndex(n.sheet, si); ctx.lastRef = { r1: n.r1, c1: n.c1 }; return this.rangeVal(s, n.r1, n.c1, n.r2, n.c2, false); }
      case 'name': {
        const nm = (this.wb.names || {})[n.name.toUpperCase()] || (this.wb.names || {})[n.name];
        if (!nm) err(E.NAME);
        const ast = parse(nm.replace(/^=/, '')); return this.ev(ast, ctx, si);
      }
      case 'un': return arrMap1(this.ev(n.a, ctx, si), x => -num(x));
      case 'bin': return this.bin(n.op, this.ev(n.a, ctx, si), this.ev(n.b, ctx, si));
      case 'fn': {
        if (L[n.name]) return L[n.name](n.args, ctx);
        const f = F[n.name];
        if (!f) err(E.NAME);
        const args = n.args.map(a => a.t === 'empty' ? undefined : this.ev(a, ctx, si));
        for (const a of args) if (isErr(a)) throw a;
        return f(args, ctx);
      }
    }
    err(E.VAL);
  }
  bin(op, a, b) {
    if (isArr(a) || isArr(b)) {
      const A = isArr(a) ? a : null, B = isArr(b) ? b : null;
      const rows = Math.max(A ? A.length : 1, B ? B.length : 1), cols = Math.max(A ? A[0].length : 1, B ? B[0].length : 1);
      const out = [];
      for (let i = 0; i < rows; i++) { const row = []; for (let j = 0; j < cols; j++) { const x = A ? A[Math.min(i, A.length - 1)][Math.min(j, A[0].length - 1)] : a, y = B ? B[Math.min(i, B.length - 1)][Math.min(j, B[0].length - 1)] : b; try { row.push(this.bin(op, x, y)); } catch (e) { if (e instanceof XErr) row.push(e); else throw e; } } out.push(row); }
      return out;
    }
    if (isErr(a)) throw a; if (isErr(b)) throw b;
    switch (op) {
      case '+': return num(a) + num(b);
      case '-': return num(a) - num(b);
      case '*': return num(a) * num(b);
      case '/': { const d = num(b); if (d === 0) err(E.DIV); return num(a) / d; }
      case '^': { const r = Math.pow(num(a), num(b)); if (isNaN(r)) err(E.NUM); return r; }
      case '&': return str(a) + str(b);
      case '=': return cmpVals(a, b) === 0;
      case '<>': return cmpVals(a, b) !== 0;
      case '<': return cmpVals(a, b) < 0;
      case '>': return cmpVals(a, b) > 0;
      case '<=': return cmpVals(a, b) <= 0;
      case '>=': return cmpVals(a, b) >= 0;
    }
    err(E.VAL);
  }
}
function arrMap1(v, f) { return isArr(v) ? v.map(r => r.map(x => { try { return f(x); } catch (e) { if (e instanceof XErr) return e; throw e; } })) : f(v); }

/* ---------- formula reference shifting (fill / copy / insert / delete) ---------- */
const REF_RX = /("(?:[^"]|"")*")|((?:(?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?)(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![\w(!])/g;
function shiftFormula(f, dr, dc) {
  return f.replace(REF_RX, (m, q, sh, ac, col, ar, row) => {
    if (q) return q;
    let c = colIndex(col), r = +row - 1;
    if (!ac) c += dc; if (!ar) r += dr;
    if (c < 0 || r < 0) return '#REF!';
    return sh + ac + colName(c) + ar + (r + 1);
  });
}
/** adjust references after inserting (count>0) or deleting (count<0) rows/cols on sheet `target`. */
function adjustFormula(f, ownSheet, target, axis, at, count) {
  return f.replace(REF_RX, (m, q, sh, ac, col, ar, row) => {
    if (q) return q;
    const shName = sh ? splitSheet(sh.slice(0, -1) + '!X')[0] : null;
    const refSheet = shName === null ? ownSheet : shName;
    if (refSheet.toLowerCase() !== target.toLowerCase()) return m;
    let c = colIndex(col), r = +row - 1;
    const v = axis === 'row' ? r : c;
    let nv = v;
    if (count > 0) { if (v >= at) nv = v + count; }
    else { if (v >= at && v < at - count) return '#REF!'; if (v >= at - count) nv = v + count; }
    if (axis === 'row') r = nv; else c = nv;
    return sh + ac + colName(c) + ar + (r + 1);
  });
}

const XL = {
  Calc, parse, tokenize, XErr, isErr, E, colName, colIndex, addr, parseAddr, parseLiteral, formatValue, formatPattern,
  shiftFormula, adjustFormula, FUNC_NAMES, toSerial, fromSerial, dateSerial, MAXR, MAXC, cmpVals, critFn, numToStr,
  FUNC_HELP: null,
};
if (typeof module !== 'undefined' && module.exports) module.exports = XL; else root.XL = XL;
})(typeof window !== 'undefined' ? window : globalThis);
