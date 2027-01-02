/* Linienwerk – Datenmodell und Geometrie (ohne DOM) */
(function (root) {
'use strict';
const LW = root.LW = {};
LW.VERSION = '1.0.1'; LW.FORMAT = 2;

LW.TYPES = {
  ubahn: 'U-Bahn', sbahn: 'S-Bahn', tram: 'Straßenbahn', bus: 'Bus',
  regio: 'Regionalbahn', fern: 'Fernverkehr', faehre: 'Fähre', seil: 'Seilbahn'
};
LW.STYLES = { solid: 'Voll', dash: 'Gestrichelt', hollow: 'Hohl' };
LW.AREAS = {
  zone: { name: 'Tarifzone', color: '#eceff1' },
  water: { name: 'Gewässer', color: '#bfe0f2' },
  green: { name: 'Park / Wald', color: '#cfe6c4' },
  block: { name: 'Stadtgebiet', color: '#e8e2d8' }
};
LW.PALETTE = ['#d7263d', '#0a5cb8', '#f2a900', '#1f8a4c', '#7b3fa0', '#e8702a', '#00a3ad', '#d64f93', '#8a5a2b', '#6b9e1f', '#5a6b7b', '#14171a'];
LW.LABELS = ['auto', 'E', 'W', 'N', 'S', 'NE', 'SE', 'NW', 'SW', 'NER', 'SWR', 'SER', 'NWR', 'free'];
LW.STATES = { ok: 'In Betrieb', plan: 'Geplant', closed: 'Geschlossen' };
LW.LAYERS = { names: 'Stationsnamen', icons: 'Symbole', areas: 'Flächen und Flüsse', links: 'Fußwege', texts: 'Texte' };
LW.STOPS = { auto: 'Automatisch', dot: 'Punkt', tick: 'Strich', inter: 'Umstieg', hub: 'Knoten' };

LW.blank = () => ({
  app: 'linienwerk', v: LW.FORMAT, name: 'Neuer Plan',
  set: { mode: 'octi', grid: 20, snap: true, showGrid: true, lineW: 9, gap: 2, radius: 18, font: 'Barlow', size: 15, stop: 'dot', bg: '#ffffff', ink: '#14171a', badges: true, hide: [], lock: false, ride: 2, change: 4 },
  stations: [], lines: [], edges: {}, links: [], areas: [], rivers: [], icons: [], texts: [],
  legend: { on: true, auto: true, x: 0, y: 0, cols: 1, signs: true }
});

/* ---- Einlesen fremder Dateien: nur bekannte Felder und Typen übernehmen ---- */
const num = (v, d, lo = -1e6, hi = 1e6) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v, d = '', n = 400) => (typeof v === 'string' ? v.slice(0, n) : d);
const col = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
const one = (v, list, d) => (list.includes(v) ? v : d);
const pts = v => (Array.isArray(v) ? v : []).filter(p => p && isFinite(p.x) && isFinite(p.y)).map(p => ({ x: num(+p.x, 0), y: num(+p.y, 0) }));
const arr = v => (Array.isArray(v) ? v : []).filter(o => o && typeof o === 'object');
LW.normalize = raw => {
  if (!raw || typeof raw !== 'object' || raw.app !== 'linienwerk') throw new Error('Das ist keine Linienwerk-Datei.');
  const d = LW.blank(), s = raw.set || {}, D = d.set, seen = new Set();
  const id = (v, p) => { let i = typeof v === 'string' && /^[a-z]\d{1,9}$/.test(v) && v[0] === p && !seen.has(v) ? v : null; if (!i) { let n = 1; while (seen.has(p + n)) n++; i = p + n; } seen.add(i); return i; };
  d.name = str(raw.name, d.name, 120);
  d.set = {
    mode: one(s.mode, ['octi', 'free'], D.mode), grid: num(s.grid, D.grid, 5, 100), snap: s.snap !== false, showGrid: s.showGrid !== false,
    lineW: num(s.lineW, D.lineW, 2, 40), gap: num(s.gap, D.gap, 0, 20), radius: num(s.radius, D.radius, 0, 100),
    font: one(s.font, ['Barlow', 'Overpass', 'Arial'], D.font), size: num(s.size, D.size, 6, 60), stop: one(s.stop, ['dot', 'tick'], D.stop),
    bg: col(s.bg, D.bg), ink: col(s.ink, D.ink), badges: s.badges !== false,
    hide: (Array.isArray(s.hide) ? s.hide : []).filter(x => x in LW.LAYERS), lock: !!s.lock, ride: num(s.ride, D.ride, 0.5, 600), change: num(s.change, D.change, 0, 600)
  };
  d.stations = arr(raw.stations).map(o => ({
    id: id(o.id, 's'), name: str(o.name), x: num(o.x, 0), y: num(o.y, 0), type: one(o.type, Object.keys(LW.STOPS), 'auto'),
    label: one(o.label, LW.LABELS, 'auto'), lx: num(o.lx, 20), ly: num(o.ly, 0), bold: !!o.bold, hide: !!o.hide, sub: str(o.sub, '', 200), state: one(o.state, Object.keys(LW.STATES), 'ok'),
    icons: (Array.isArray(o.icons) ? o.icons : []).filter(i => typeof i === 'string' && /^[a-z]+$/.test(i)).slice(0, 12)
  }));
  const S = new Set(d.stations.map(o => o.id));
  d.lines = arr(raw.lines).map((o, i) => ({
    id: id(o.id, 'l'), num: str(o.num, '', 12), name: str(o.name), color: col(o.color, LW.PALETTE[i % LW.PALETTE.length]),
    type: one(o.type, Object.keys(LW.TYPES), 'ubahn'), style: one(o.style, Object.keys(LW.STYLES), 'solid'), w: num(o.w, 1, 0.3, 3), mid: !!o.mid,
    routes: ((Array.isArray(o.routes) ? o.routes : []).filter(Array.isArray).map(r => LW.tidy(r.filter(x => S.has(x)))).filter(r => r.length))
  }));
  d.lines.forEach(l => { if (!l.routes.length) l.routes = [[]]; });
  for (const [k, e] of Object.entries(raw.edges || {})) {
    const [a, b] = k.split('|'); if (!e || !S.has(a) || !S.has(b) || !(a < b)) continue;
    const o = {}; if (['octi', 'free'].includes(e.mode)) o.mode = e.mode; if (['a', 'b', 'z'].includes(e.bend)) o.bend = e.bend;
    const p = pts(e.pts); if (p.length) o.pts = p;
    if (Array.isArray(e.order)) o.order = e.order.filter(x => typeof x === 'string').slice(0, 60);
    if (typeof e.min === 'number' && e.min > 0) o.min = num(e.min, 2, 0.5, 6000);
    d.edges[k] = o;
  }
  const seenL = new Set(); d.links = arr(raw.links).filter(o => S.has(o.a) && S.has(o.b) && o.a !== o.b && !seenL.has(LW.key(o.a, o.b)) && seenL.add(LW.key(o.a, o.b))).map(o => ({ id: id(o.id, 'w'), a: o.a, b: o.b, min: num(o.min, 5, 0.5, 600) }));
  d.areas = arr(raw.areas).map(o => { const kind = one(o.kind, Object.keys(LW.AREAS), 'zone'); const a = { id: id(o.id, 'a'), kind, name: str(o.name), color: col(o.color, LW.AREAS[kind].color), pts: pts(o.pts), round: num(o.round, 20, 0, 400) }; if (isFinite(o.tx) && isFinite(o.ty)) { a.tx = +o.tx; a.ty = +o.ty; } return a; }).filter(a => a.pts.length > 2);
  d.rivers = arr(raw.rivers).map(o => ({ id: id(o.id, 'r'), name: str(o.name), color: col(o.color, '#bfe0f2'), w: num(o.w, 18, 1, 200), at: num(o.at, 50, 0, 100), pts: pts(o.pts) })).filter(r => r.pts.length > 1);
  d.icons = arr(raw.icons).map(o => ({ id: id(o.id, 'i'), kind: /^[a-z]+$/.test(o.kind) ? o.kind : 'info', x: num(o.x, 0), y: num(o.y, 0), size: num(o.size, 24, 8, 200) }));
  d.texts = arr(raw.texts).map(o => ({ id: id(o.id, 't'), text: str(o.text, 'Text', 2000), x: num(o.x, 0), y: num(o.y, 0), size: num(o.size, 20, 6, 200), color: col(o.color, '#14171a'), bold: !!o.bold }));
  const g = raw.legend || {};
  d.legend = { on: g.on !== false, auto: g.auto === true, x: num(g.x, 0), y: num(g.y, 0), cols: num(Math.round(g.cols), 1, 1, 4), signs: g.signs !== false };
  return d;
};

/* ---- Hilfen für Linien und Zuordnung ---- */
LW.nextId = (doc, p) => {
  const all = { s: 'stations', l: 'lines', a: 'areas', r: 'rivers', i: 'icons', t: 'texts', w: 'links' }[p];
  return p + (doc[all].reduce((m, o) => Math.max(m, +o.id.slice(1)), 0) + 1);
};
LW.key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
LW.tidy = r => r.filter((s, i) => i === 0 || s !== r[i - 1]);
LW.isRing = r => r.length > 3 && r[0] === r[r.length - 1];
LW.stopsOf = l => [...new Set(l.routes.flat())];
LW.linesAt = (doc, sid) => doc.lines.filter(l => l.routes.some(r => r.includes(sid)));
LW.ends = l => {
  // Endstationen: Stationen mit nur einer Nachbarstation in dieser Linie
  const nb = new Map();
  for (const r of l.routes) r.forEach((s, i) => { const set = nb.get(s) || nb.set(s, new Set()).get(s); if (i) set.add(r[i - 1]); if (i < r.length - 1) set.add(r[i + 1]); });
  return [...nb].filter(([, v]) => v.size === 1).map(([k, v]) => ({ s: k, nb: [...v][0] }));
};
// Text für die Endstationen: „A – B“, bei Ästen „A – B / C“
LW.endText = (l, name) => {
  if (LW.isRing(l.routes[0])) return 'Ringlinie'; const e = LW.ends(l).map(x => x.s); if (!e.length) return '';
  const a = l.routes[0][0], first = e.includes(a) ? a : e[0], rest = e.filter(x => x !== first); return name(first) + (rest.length ? ' – ' + rest.map(name).join(' / ') : '');
};
LW.unassign = (l, sid) => {
  l.routes = l.routes.map((r, i) => {
    const ring = LW.isRing(r); let q = LW.tidy(r.filter(s => s !== sid));
    if (ring && q.length > 2 && q[0] !== q[q.length - 1]) q = [...q, q[0]];
    if (i > 0 && q.length < 2) q = [];
    return q;
  }).filter((r, i) => i === 0 || r.length);
};
LW.assign = (doc, l, sid) => {
  // an der Stelle einfügen, die den kleinsten Umweg macht
  if (LW.stopsOf(l).includes(sid)) return;
  const P = new Map(doc.stations.map(s => [s.id, s])), s = P.get(sid), D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let best = { c: Infinity, r: 0, i: 0 };
  l.routes.forEach((r, ri) => {
    if (!r.length) { if (ri === 0 && l.routes.length === 1) best = { c: 0, r: 0, i: 0 }; return; }
    const ring = LW.isRing(r);
    if (!ring) { const c0 = D(s, P.get(r[0])), c1 = D(s, P.get(r[r.length - 1])); if (c1 <= best.c && ri === 0 || c1 < best.c) best = { c: c1, r: ri, i: r.length }; if (ri === 0 && c0 < best.c) best = { c: c0, r: ri, i: 0 }; }
    for (let i = 1; i < r.length; i++) { const a = P.get(r[i - 1]), b = P.get(r[i]), c = D(a, s) + D(s, b) - D(a, b); if (c < best.c) best = { c, r: ri, i }; }
  });
  l.routes[best.r].splice(best.i, 0, sid);
};
LW.removeStation = (doc, sid) => {
  doc.lines.forEach(l => LW.unassign(l, sid));
  doc.stations = doc.stations.filter(s => s.id !== sid);
  for (const k of Object.keys(doc.edges)) if (k.split('|').includes(sid)) delete doc.edges[k];
  doc.links = doc.links.filter(w => w.a !== sid && w.b !== sid);
};
LW.prune = doc => {
  const used = new Set(); doc.lines.forEach(l => l.routes.forEach(r => r.forEach((s, i) => { if (i) used.add(LW.key(r[i - 1], s)); })));
  for (const k of Object.keys(doc.edges)) if (!used.has(k) || !Object.keys(doc.edges[k]).length) delete doc.edges[k];
};
LW.findPath = (doc, a, b) => {
  // kürzester Weg über vorhandene Abschnitte
  const nb = {}, P = new Map(doc.stations.map(s => [s.id, s]));
  doc.lines.forEach(l => l.routes.forEach(r => r.forEach((s, i) => { if (i) { (nb[s] ||= new Set()).add(r[i - 1]); (nb[r[i - 1]] ||= new Set()).add(s); } })));
  const dist = { [a]: 0 }, prev = {}, open = new Set([a]);
  while (open.size) {
    let u = null; for (const x of open) if (u === null || dist[x] < dist[u]) u = x; open.delete(u); if (u === b) break;
    for (const v of nb[u] || []) { const d = dist[u] + Math.hypot(P.get(u).x - P.get(v).x, P.get(u).y - P.get(v).y); if (dist[v] === undefined || d < dist[v]) { dist[v] = d; prev[v] = u; open.add(v); } }
  }
  if (prev[b] === undefined) return null; const out = [b]; while (out[0] !== a) out.unshift(prev[out[0]]); return out;
};

/* ---- Fahrzeiten und Verbindungssuche ---- */
LW.ride = (doc, a, b) => doc.edges[LW.key(a, b)]?.min || doc.set.ride;
LW.lineTime = (doc, l) => l.routes[0].reduce((t, s, i, r) => (i ? t + LW.ride(doc, r[i - 1], s) : t), 0);
LW.trip = (doc, from, to) => {
  // Zustand: Station + benutzte Linie ('' = zu Fuß / am Bahnsteig)
  const st = new Map(doc.stations.map(s => [s.id, s])), open = s => st.get(s).state === 'ok', adj = new Map(), add = (a, x) => (adj.get(a) || adj.set(a, []).get(a)).push(x);
  if (!open(from) || !open(to)) return null;
  doc.lines.forEach(l => { if (l.style !== 'hollow') l.routes.forEach(r => r.forEach((s, i) => { if (i) { const m = LW.ride(doc, r[i - 1], s); add(r[i - 1], { to: s, l: l.id, m }); add(s, { to: r[i - 1], l: l.id, m }); } })); });
  doc.links.forEach(w => { add(w.a, { to: w.b, w: w.id, m: w.min }); add(w.b, { to: w.a, w: w.id, m: w.min }); });
  const key = (s, l) => s + '/' + l, D = new Map([[key(from, ''), 0]]), prev = new Map(), done = new Set(), Q = [{ s: from, l: '', c: 0, first: true }];
  while (Q.length) {
    let bi = 0; for (let i = 1; i < Q.length; i++) if (Q[i].c < Q[bi].c) bi = i; const q = Q.splice(bi, 1)[0], k = key(q.s, q.l); if (done.has(k)) continue; done.add(k);
    if (q.s === to) { const legs = []; let c = k; while (prev.has(c)) { const p = prev.get(c); legs.unshift(p); c = p.k; }
      const out = []; for (const g of legs) { const z = out[out.length - 1]; if (z && g.x.l && z.l === g.x.l) { z.stops.push(g.x.to); z.min += g.x.m; } else out.push({ l: g.x.l || null, w: g.x.w || null, min: g.x.m, stops: [g.s, g.x.to] }); }
      const rides = out.filter(o => o.l).length; return { legs: out, min: q.c, changes: Math.max(0, rides - 1) }; }
    for (const x of adj.get(q.s) || []) {
      const nl = x.l || '', sw = nl !== q.l && !!nl; if ((sw || !nl) && !open(q.s)) continue; if (!nl && !open(x.to)) continue;
      // Umsteigezeit nur zwischen zwei Fahrten, nicht beim ersten Einsteigen; winziger Zuschlag bevorzugt weniger Umstiege
      const c = q.c + x.m + (sw && q.rode ? doc.set.change + 1e-4 : 0), n = key(x.to, nl); if (c < (D.get(n) ?? Infinity) - 1e-9) { D.set(n, c); prev.set(n, { k, s: q.s, x }); Q.push({ s: x.to, l: nl, c, rode: q.rode || !!nl }); }
    }
  }
  return null;
};
/* ---- Teile kopieren und einfügen (auch ganze Pläne) ---- */
LW.extract = (doc, sel) => {
  const has = k => new Set(sel.filter(s => s.k === k).map(s => s.id)), S = has('station'), c = o => JSON.parse(JSON.stringify(o)), f = LW.blank();
  f.stations = c(doc.stations.filter(s => S.has(s.id))); f.links = c(doc.links.filter(w => S.has(w.a) && S.has(w.b)));
  for (const [n, k] of [['icons', 'icon'], ['texts', 'text'], ['areas', 'area'], ['rivers', 'river']]) { const h = has(k); f[n] = c(doc[n].filter(o => h.has(o.id))); }
  for (const [k, e] of Object.entries(doc.edges)) if (k.split('|').every(x => S.has(x))) f.edges[k] = c(e);
  doc.lines.forEach(l => { const R = []; l.routes.forEach(r => { let run = []; for (const s of [...r, null]) { if (S.has(s)) run.push(s); else { if (run.length > 1) R.push(run); run = []; } } }); if (R.length) f.lines.push({ ...c(l), routes: R }); });
  return f;
};
LW.insert = (doc, f, dx, dy, join) => {
  // neue Kennungen vergeben, damit nichts Vorhandenes überschrieben wird. join: gleiche Linie weiterverwenden
  const sel = [], M = new Map(), mv = p => ({ ...p, x: p.x + dx, y: p.y + dy });
  for (const s of f.stations) { const id = LW.nextId(doc, 's'); M.set(s.id, id); doc.stations.push({ ...mv(s), icons: [...s.icons], id }); sel.push({ k: 'station', id }); }
  for (const l of f.lines) {
    const routes = l.routes.map(r => r.map(x => M.get(x))), old = join && doc.lines.find(x => x.id === l.id && x.num === l.num);
    const id = old ? old.id : LW.nextId(doc, 'l'); M.set(l.id, id);
    if (old) { if (!old.routes[0].length) old.routes = routes; else old.routes.push(...routes); } else doc.lines.push({ ...l, id, routes });
  }
  for (const [k, e] of Object.entries(f.edges)) { const [a, b] = k.split('|'), A = M.get(a), B = M.get(b), n = LW.key(A, B), o = { ...e }; if (e.pts) { o.pts = e.pts.map(mv); if (!n.startsWith(A + '|')) o.pts.reverse(); } if (e.order) o.order = e.order.map(x => M.get(x)).filter(Boolean); doc.edges[n] = o; }
  for (const w of f.links) doc.links.push({ ...w, id: LW.nextId(doc, 'w'), a: M.get(w.a), b: M.get(w.b) });
  for (const [n, k, p] of [['areas', 'area', 'a'], ['rivers', 'river', 'r'], ['icons', 'icon', 'i'], ['texts', 'text', 't']]) for (const o of f[n]) {
    const q = { ...(o.pts ? { ...o, pts: o.pts.map(mv) } : mv(o)), id: LW.nextId(doc, p) }; if (o.tx !== undefined) { q.tx += dx; q.ty += dy; } doc[n].push(q); sel.push({ k, id: q.id });
  }
  return sel;
};

/* ---- Geometrie ---- */
const V = (a, b) => { const x = b.x - a.x, y = b.y - a.y, l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
const cross = (a, b) => a.x * b.y - a.y * b.x, dot = (a, b) => a.x * b.x + a.y * b.y;
const ang = (a, b) => Math.abs(Math.atan2(cross(a, b), dot(a, b)));
LW.dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
LW.octi = (p, q, bend) => {
  const dx = q.x - p.x, dy = q.y - p.y, ax = Math.abs(dx), ay = Math.abs(dy), m = Math.min(ax, ay), sx = Math.sign(dx), sy = Math.sign(dy);
  if (m < 0.5 || Math.abs(ax - ay) < 0.5) return [p, q];
  if (bend === 'z') { const rx = (dx - sx * m) / 2, ry = (dy - sy * m) / 2; return [p, { x: p.x + rx, y: p.y + ry }, { x: q.x - rx, y: q.y - ry }, q]; }
  return bend === 'b' ? [p, { x: q.x - sx * m, y: q.y - sy * m }, q] : [p, { x: p.x + sx * m, y: p.y + sy * m }, q];
};
LW.route = (a, b, mode, bend, before, after) => {
  if (mode === 'free') return [a, b];
  if (bend && bend !== 'auto') return LW.octi(a, b, bend);
  const cost = p => { let c = 0; const f = t => t * t + (t > 1.7 ? 6 : 0); if (before) c += f(ang(V(before, a), V(p[0], p[1]))); if (after) c += f(ang(V(p[p.length - 2], p[p.length - 1]), V(b, after))); return c; };
  const A = LW.octi(a, b, 'a'), B = LW.octi(a, b, 'b'); return cost(B) < cost(A) - 1e-6 ? B : A;
};
const clean = p => p.filter((q, i) => i === 0 || LW.dist(q, p[i - 1]) > 0.01);
const offsetLine = (p, o) => {
  if (!o) return p.map(q => ({ ...q }));
  const n = []; for (let i = 0; i < p.length - 1; i++) { const d = V(p[i], p[i + 1]); n.push({ x: -d.y, y: d.x }); }
  return p.map((q, i) => {
    const a = n[Math.max(0, i - 1)], b = n[Math.min(n.length - 1, i)], k = Math.max(0.25, 1 + dot(a, b));
    return { x: q.x + (a.x + b.x) / k * o, y: q.y + (a.y + b.y) / k * o };
  });
};
const R1 = v => Math.round(v * 100) / 100;
LW.roundPath = (p, r, closed) => {
  // r: Zahl oder Funktion(Index, Drehrichtung)
  const n = p.length; if (n < 2) return '';
  const rad = (i, t) => (typeof r === 'function' ? r(i, t) : r);
  let d = ''; const corner = (a, c, b, i, first) => {
    const d1 = V(a, c), d2 = V(c, b), th = ang(d1, d2), t = Math.sign(cross(d1, d2));
    const R = Math.max(0, rad(i, t)); let cut = R * Math.tan(th / 2);
    if (th < 0.02 || th > 2.7 || R < 0.5) return (first ? 'M' : 'L') + R1(c.x) + ' ' + R1(c.y);
    const lim = Math.min(LW.dist(a, c), LW.dist(c, b)) / 2; let q = R; if (cut > lim) { cut = lim; q = cut / Math.tan(th / 2); }
    return (first ? 'M' : 'L') + R1(c.x - d1.x * cut) + ' ' + R1(c.y - d1.y * cut) + 'A' + R1(q) + ' ' + R1(q) + ' 0 0 ' + (t > 0 ? 1 : 0) + ' ' + R1(c.x + d2.x * cut) + ' ' + R1(c.y + d2.y * cut);
  };
  if (closed) { for (let i = 0; i < n; i++) d += corner(p[(i + n - 1) % n], p[i], p[(i + 1) % n], i, i === 0); return d + 'Z'; }
  d = 'M' + R1(p[0].x) + ' ' + R1(p[0].y);
  for (let i = 1; i < n - 1; i++) d += corner(p[i - 1], p[i], p[i + 1], i);
  return d + 'L' + R1(p[n - 1].x) + ' ' + R1(p[n - 1].y);
};
LW.hull = p => {
  const q = [...p].sort((a, b) => a.x - b.x || a.y - b.y); if (q.length < 3) return q;
  const half = s => { const h = []; for (const c of s) { while (h.length > 1 && (h[h.length - 1].x - h[h.length - 2].x) * (c.y - h[h.length - 2].y) - (h[h.length - 1].y - h[h.length - 2].y) * (c.x - h[h.length - 2].x) <= 1e-6) h.pop(); h.push(c); } h.pop(); return h; };
  return [...half(q), ...half([...q].reverse())];
};
LW.segDist = (p, a, b) => { const x = b.x - a.x, y = b.y - a.y, l = x * x + y * y, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / l)) : 0; return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y); };
LW.polyDist = (p, q, closed) => { let m = Infinity, at = 0; const n = q.length; for (let i = 0; i < (closed ? n : n - 1); i++) { const d = LW.segDist(p, q[i], q[(i + 1) % n]); if (d < m) { m = d; at = i; } } if (n === 1) m = LW.dist(p, q[0]); return { d: m, i: at }; };
LW.inside = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) c = !c; return c; };
// Länge eines Segments innerhalb eines Rechtecks
const clipLen = (a, b, x0, y0, x1, y1) => {
  let t0 = 0, t1 = 1; const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dy, a.y - y0], [dy, y1 - a.y]]) { if (Math.abs(p) < 1e-9) { if (q < 0) return 0; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); if (t0 > t1) return 0; } }
  return Math.max(0.01, (t1 - t0) * Math.hypot(dx, dy));
};

/* ---- Gesamtlayout ---- */
LW.measure = (t, size) => t.length * size * 0.55; // wird im Programm durch echte Textmessung ersetzt
LW.lineW = (doc, l) => doc.set.lineW * l.w;
LW.edgePts = (doc, P, k, ctx) => {
  const [a, b] = k.split('|'), e = doc.edges[k] || {}, mode = e.mode || doc.set.mode, w = [P.get(a), ...(e.pts || []), P.get(b)].map(q => ({ x: q.x, y: q.y }));
  const out = [w[0]];
  for (let i = 0; i < w.length - 1; i++) out.push(...LW.route(w[i], w[i + 1], mode, e.bend, i ? w[i - 1] : ctx?.before, i < w.length - 2 ? w[i + 2] : ctx?.after).slice(1));
  const c = clean(out); return c.length < 2 ? [w[0], { x: w[0].x + 0.01, y: w[0].y }] : c;
};
LW.layout = doc => {
  const P = new Map(doc.stations.map(s => [s.id, s])), E = new Map(), set = doc.set;
  /* 1. Abschnitte (Station zu Station) sammeln */
  doc.lines.forEach((l, li) => l.routes.forEach((r, ri) => {
    for (let i = 1; i < r.length; i++) {
      const k = LW.key(r[i - 1], r[i]); let e = E.get(k);
      if (!e) { const f = k.startsWith(r[i - 1] + '|'), n0 = P.get(r[i - 2]), n1 = P.get(r[i + 1]); E.set(k, e = { k, a: k.split('|')[0], b: k.split('|')[1], lines: [], draw: [], ctx: f ? { before: n0, after: n1 } : { before: n1, after: n0 } }); }
      if (!e.lines.includes(li)) e.lines.push(li);
    }
  }));
  for (const e of E.values()) e.pts = LW.edgePts(doc, P, e.k, e.ctx);
  /* 2. Gemeinsame Trassen finden. Entscheidend ist der Verlauf, nicht die Haltefolge: Jeder Abschnitt wird
        in Teilstücke zerlegt, sodass deckungsgleiche Stücke verschiedener Linien dasselbe Teilstück benutzen. */
  const nodes = [], cells = new Map(), CELL = 4, cid = (x, y) => x * 73856093 ^ y * 19349663;
  const node = p => {
    const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (const i of cells.get(cid(x, y)) || []) if (Math.abs(nodes[i].x - p.x) < 1.5 && Math.abs(nodes[i].y - p.y) < 1.5) return i;
    const i = nodes.push({ x: p.x, y: p.y }) - 1, c = cid(cx, cy); (cells.get(c) || cells.set(c, []).get(c)).push(i); return i;
  };
  doc.stations.forEach(node);
  const segs = [], tol = set.lineW;
  for (const e of E.values()) for (let i = 1; i < e.pts.length; i++) {
    const p = e.pts[i - 1], q = e.pts[i], u = V(p, q);
    segs.push({ e, i, p, q, u, len: LW.dist(p, q), cut: [], x0: Math.min(p.x, q.x) - tol, x1: Math.max(p.x, q.x) + tol, y0: Math.min(p.y, q.y) - tol, y1: Math.max(p.y, q.y) + tol });
  }
  const order = [...segs].sort((a, b) => a.x0 - b.x0), minLen = Math.max(4, set.lineW * 0.8);
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length && order[j].x0 <= order[i].x1; j++) {
    const S = order[i], T = order[j]; if (S.e === T.e || S.y1 < T.y0 || T.y1 < S.y0 || Math.abs(cross(S.u, T.u)) > 0.1) continue;
    const at = (Z, p) => { const x = p.x - Z.p.x, y = p.y - Z.p.y; return { t: x * Z.u.x + y * Z.u.y, d: Math.abs(x * Z.u.y - y * Z.u.x), p }; };
    const ts = [at(S, T.p), at(S, T.q)].sort((a, b) => a.t - b.t), ss = [at(T, S.p), at(T, S.q)];
    if (Math.min(ts[1].t, S.len) - Math.max(ts[0].t, 0) < minLen) continue;
    // Abstand an beiden Enden der Überlappung prüfen
    const ends = [...ts.filter(q => q.t > -0.01 && q.t < S.len + 0.01), ...ss.filter(q => q.t > -0.01 && q.t < T.len + 0.01)]; if (ends.some(q => q.d > tol)) continue;
    ts.forEach(q => { if (q.t > 1 && q.t < S.len - 1) S.cut.push(q); }); ss.forEach(q => { if (q.t > 1 && q.t < T.len - 1) T.cut.push(q); });
  }
  const atoms = new Map(), ak = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
  for (const e of E.values()) e.chain = [node(e.pts[0])];
  for (const s of segs) { s.cut.sort((a, b) => a.t - b.t); const c = s.e.chain; for (const n of [...s.cut.map(q => node(q.p)), node(s.q)]) if (n !== c[c.length - 1]) c.push(n); }
  /* Linien als Folge von Teilstücken; stop = Station, an der die Linie hält */
  const X = doc.lines.map((l, li) => l.routes.map((r, ri) => {
    const out = r.length ? [{ n: node(P.get(r[0])), stop: r[0], e: null }] : [];
    for (let i = 1; i < r.length; i++) { const e = E.get(LW.key(r[i - 1], r[i])), c = e.a === r[i - 1] ? e.chain : [...e.chain].reverse(); for (let q = 1; q < c.length; q++) out.push({ n: c[q], e }); if (c.length > 1) out[out.length - 1].stop = r[i]; }
    for (let i = 1; i < out.length; i++) {
      const a = out[i - 1].n, b = out[i].n, k = ak(a, b); let t = atoms.get(k); if (!t) atoms.set(k, t = { a: Math.min(a, b), b: Math.max(a, b), use: [], o: 0, es: new Set() });
      t.es.add(out[i].e); if (!t.use.some(u => u.li === li)) t.use.push({ li, ri, i, d: a < b ? 1 : -1 });
    }
    return out;
  }));
  const atom = (a, b) => atoms.get(ak(a, b)), dirAt = (t, from) => (from === t.a ? V(nodes[t.a], nodes[t.b]) : V(nodes[t.b], nodes[t.a]));
  /* 3. Einheitliche Richtung entlang der Linien, damit Bündel nicht springen */
  X.forEach(L => L.forEach(r => {
    const s = []; for (let i = 1; i < r.length; i++) s.push([atom(r[i - 1].n, r[i].n), r[i - 1].n < r[i].n ? 1 : -1]);
    const f = s.find(([t]) => t.o); let cur = f ? f[0].o * f[1] : 1;
    for (const [t, d] of s) { if (t.o) cur = t.o * d; else t.o = cur * d; }
  }));
  /* 4. Reihenfolge im Bündel: wer links abzweigt, liegt links; durchfahrende Linien liegen außen */
  const where = new Map(); doc.stations.forEach(s => where.set(node(s), s.id));
  const skips = X.map(L => L.reduce((c, r) => c + r.filter(q => !q.stop && where.has(q.n)).length, 0));
  const walk = (ta, u1, u2, fwd) => {
    const r1 = X[u1.li][u1.ri], r2 = X[u2.li][u2.ri], s1 = u1.d * ta.o * fwd, s2 = u2.d * ta.o * fwd; let i1 = s1 > 0 ? u1.i : u1.i - 1, i2 = s2 > 0 ? u2.i : u2.i - 1, t = ta;
    for (let g = 0; g < 4000; g++) {
      const at = r1[i1].n, n1 = r1[i1 + s1]?.n, n2 = r2[i2 + s2]?.n; if (n1 === undefined || n2 === undefined) return 0;
      if (n1 === n2) { t = atom(at, n1); i1 += s1; i2 += s2; continue; }
      const inn = dirAt(t, at), d0 = { x: -inn.x, y: -inn.y }, w = n => { const d = dirAt(atom(at, n), at); return Math.atan2(cross(d0, d), dot(d0, d)); };
      const df = w(n1) - w(n2); return Math.abs(df) < 0.02 ? 0 : Math.sign(df) * fwd;
    }
    return 0;
  };
  for (const t of atoms.values()) {
    const sc = t.use.map(u => ({ u, w: 0 }));
    for (let i = 0; i < sc.length; i++) for (let j = i + 1; j < sc.length; j++) { const c = walk(t, sc[i].u, sc[j].u, 1) || walk(t, sc[i].u, sc[j].u, -1) || Math.sign(skips[sc[i].u.li] - skips[sc[j].u.li]) || Math.sign(sc[i].u.li - sc[j].u.li); sc[i].w += c; sc[j].w -= c; }
    sc.sort((a, b) => a.w - b.w || a.u.li - b.u.li);
    let man = null; for (const e of t.es) man ||= doc.edges[e.k]?.order;
    if (man) { const ix = x => { const i = man.indexOf(doc.lines[x.u.li].id); return i < 0 ? 99 : i; }; sc.sort((a, b) => ix(a) - ix(b)); }
    t.use = sc.map(x => x.u);
    const ws = t.use.map(u => LW.lineW(doc, doc.lines[u.li])); t.w = ws.reduce((a, b) => a + b, 0) + set.gap * (ws.length - 1);
    let x = -t.w / 2; t.use.forEach((u, i) => { u.off = x + ws[i] / 2; x += ws[i] + set.gap; }); t.p = nodes[t.a]; t.q = nodes[t.b];
  }
  /* 5. Linienzüge und Haltepunkte */
  const at = new Map(doc.stations.map(s => [s.id, { pts: [], ends: [], lines: new Set() }])), paths = [], served = new Map();
  X.forEach((L, li) => L.forEach(r => r.forEach(q => { if (q.stop) (served.get(q.stop) || served.set(q.stop, new Set()).get(q.stop)).add(li); })));
  const J = (s, d1, o1, d2, o2, open, l1, l2) => {
    const n1 = { x: -d1.y, y: d1.x }, n2 = { x: -d2.y, y: d2.x }, det = cross(n1, n2), A = { x: s.x + n1.x * o1, y: s.y + n1.y * o1 }, B = { x: s.x + n2.x * o2, y: s.y + n2.y * o2 };
    if (Math.abs(det) > 0.3) { const v = { x: (o1 * n2.y - o2 * n1.y) / det, y: (o2 * n1.x - o1 * n2.x) / det }; if (Math.hypot(v.x, v.y) < 2.5 * Math.max(Math.abs(o1), Math.abs(o2)) + 0.1) return [{ x: s.x + v.x, y: s.y + v.y }]; }
    const g = LW.dist(A, B); if (g < 0.6) return [{ x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }];
    if (open) { const h1 = Math.min(g * 1.3, l1 * 0.4), h2 = Math.min(g * 1.3, l2 * 0.4); return [{ x: A.x - d1.x * h1, y: A.y - d1.y * h1 }, { x: B.x + d2.x * h2, y: B.y + d2.y * h2 }]; } // sanfter Spurwechsel auf freier Strecke
    return [A, B];
  };
  X.forEach((L, li) => L.forEach(r => {
    if (!r.length) return; const n = r.length;
    const note = (sid, ps, d) => { const a = at.get(sid); a.lines.add(li); ps.forEach(p => a.pts.push({ x: p.x, y: p.y, li, d })); };
    if (n === 1) { const p = nodes[r[0].n]; note(r[0].stop, [p], { x: 1, y: 0 }); return; }
    const G = []; for (let i = 1; i < n; i++) { const t = atom(r[i - 1].n, r[i].n), u = t.use.find(q => q.li === li), f = r[i - 1].n === t.a; G.push({ d: V(nodes[r[i - 1].n], nodes[r[i].n]), off: u.off * t.o * (f ? 1 : -1), max: t.w / 2, len: LW.dist(t.p, t.q) }); }
    const ring = n > 3 && r[0].n === r[n - 1].n, side = (p, g) => ({ x: p.x - g.d.y * g.off, y: p.y + g.d.x * g.off }), out = [], meta = [], joints = [];
    for (let i = 0; i < n; i++) {
      const p = nodes[r[i].n]; let g1 = G[i - 1], g2 = G[i], js; if (ring && i === 0) g1 = G[n - 2]; if (ring && i === n - 1) g2 = G[0];
      if (!g1 || !g2) js = [side(p, g1 || g2)]; else js = J(p, g1.d, g1.off, g2.d, g2.off, !(r[i].stop && served.get(r[i].stop).size > 1), g1.len, g2.len);
      if (r[i].stop) { const m = g1 && g2 ? { x: g1.d.x + g2.d.x, y: g1.d.y + g2.d.y } : (g1 || g2).d, ml = Math.hypot(m.x, m.y), open = js.length > 1 && served.get(r[i].stop).size < 2; if (!(ring && i === n - 1)) note(r[i].stop, open ? [{ x: (js[0].x + js[1].x) / 2, y: (js[0].y + js[1].y) / 2 }] : js, ml > 0.2 ? { x: m.x / ml, y: m.y / ml } : (g2 || g1).d); }
      joints.push([out.length, out.length + js.length - 1]);
      const cl = ring && i === n - 1 ? js.slice(0, 1) : ring && i === 0 ? js.slice(-1) : js; if (cl.length < js.length) joints[i] = [out.length, out.length];
      cl.forEach(q => { out.push(q); meta.push({ st: r[i].stop, off: g1 ? g1.off : g2.off, max: Math.max(g1?.max || 0, g2?.max || 0), jog: js.length > 1 }); });
    }
    let from = 0; for (let i = 1; i < n; i++) if (r[i].stop) { const e = r[i].e; if (!e.draw.some(q => q.li === li)) e.draw.push({ li, pts: out.slice(joints[from][1], joints[i][0] + 1) }); from = i; }
    const free = set.mode === 'free' ? 2 : 1;
    paths.push({ li, pts: out, d: LW.roundPath(out, (i, t) => { const m = meta[i]; return m.jog ? set.lineW : m.st ? set.radius * 0.5 : Math.max(set.radius * free, m.max + 3) - t * m.off; }) });
  }));
  for (const e of E.values()) { // Linien auf dieser Trasse, in gezeichneter Reihenfolge
    const all = new Map(); for (let i = 1; i < e.chain.length; i++) { const t = atom(e.chain[i - 1], e.chain[i]); t.use.forEach((u, q) => { const v = all.get(u.li); if (!v || t.use.length > v.n) all.set(u.li, { q, n: t.use.length }); }); }
    e.use = [...all].sort((a, b) => a[1].q - b[1].q).map(([li]) => ({ li })); e.w = Math.max(...e.lines.map(li => LW.lineW(doc, doc.lines[li])));
  }
  const near = new Map(); for (const t of atoms.values()) for (const [n, m] of [[t.a, t.b], [t.b, t.a]]) { const d = V(nodes[n], nodes[m]), x = Math.abs(d.y) * t.w / 2, y = Math.abs(d.x) * t.w / 2, o = near.get(n); if (o) { o.x = Math.max(o.x, x); o.y = Math.max(o.y, y); } else near.set(n, { x, y }); }
  /* 6. Stationen: Form und Ausdehnung */
  const M = new Map();
  doc.lines.forEach((l, li) => LW.ends(l).forEach(({ s, nb }) => { const e = E.get(LW.key(s, nb)); if (e && e.chain.length > 1) { const c = e.a === s ? e.chain : [...e.chain].reverse(), d = V(nodes[c[0]], nodes[c[1]]); at.get(s).ends.push({ li, out: { x: -d.x, y: -d.y } }); } }));
  for (const s of doc.stations) {
    const a = at.get(s.id), n = a.lines.size; let type = s.type;
    if (type === 'auto') type = n === 0 ? 'none' : n > 1 || a.ends.length ? 'inter' : set.stop; else if (n === 0) type = 'none';
    const p = a.pts.length ? a.pts : [{ x: s.x, y: s.y, li: -1, d: { x: 1, y: 0 } }], h = LW.hull(p.filter((q, i) => p.findIndex(z => LW.dist(z, q) < 0.5) === i));
    const lw = Math.max(...[...a.lines].map(i => LW.lineW(doc, doc.lines[i])), set.lineW * 0.6);
    const r = type === 'hub' ? lw * 0.5 + 6.5 : type === 'inter' ? lw * 0.5 + 2.6 : type === 'none' ? set.lineW * 0.55 : lw * 0.5;
    const xs = h.map(q => q.x), ys = h.map(q => q.y);
    const nr = near.get(node(s)) || { x: 0, y: 0 };
    M.set(s.id, { s, type, bx: nr.x, by: nr.y, pts: p, hull: h, r, lw, ends: a.ends, lines: a.lines, x0: Math.min(...xs) - r, x1: Math.max(...xs) + r, y0: Math.min(...ys) - r, y1: Math.max(...ys) + r, cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 });
  }
  /* 7. Beschriftung */
  const res = { P, E, atoms, paths, M, badges: [], labels: new Map() };
  placeText(doc, res); return res;
};

const badgeBox = (doc, l, k = 1) => { const f = doc.set.size * 0.86 * k, t = l.num || '?'; const h = f * 1.5; return { f, h, w: Math.max(h * (l.type === 'sbahn' ? 1.25 : 1.05), LW.measure(t, f, true, doc.set.font) + f * 0.8) }; };
LW.badgeBox = badgeBox;
function placeText(doc, L) {
  const set = doc.set, segs = [], marks = [], boxes = [], fs = set.size, lh = fs * 1.12;
  for (const t of L.atoms.values()) segs.push({ a: t.p, b: t.q, w: t.w / 2, x0: Math.min(t.p.x, t.q.x), x1: Math.max(t.p.x, t.q.x), y0: Math.min(t.p.y, t.q.y), y1: Math.max(t.p.y, t.q.y) });
  for (const w of doc.links) { const a = L.M.get(w.a), b = L.M.get(w.b); segs.push({ a: { x: a.cx, y: a.cy }, b: { x: b.cx, y: b.cy }, w: 2, x0: Math.min(a.cx, b.cx), x1: Math.max(a.cx, b.cx), y0: Math.min(a.cy, b.cy), y1: Math.max(a.cy, b.cy) }); }
  for (const m of L.M.values()) marks.push(m);
  doc.icons.forEach(i => boxes.push({ id: i.id, x0: i.x - i.size / 2, x1: i.x + i.size / 2, y0: i.y - i.size / 2, y1: i.y + i.size / 2 }));
  const cost = (bs, id, lim = Infinity) => {
    let c = 0;
    for (const b of bs) {
      if (c > lim) return c;
      for (const s of segs) { if (s.x1 + s.w < b.x0 || s.x0 - s.w > b.x1 || s.y1 + s.w < b.y0 || s.y0 - s.w > b.y1) continue; const n = clipLen(s.a, s.b, b.x0 - s.w, b.y0 - s.w, b.x1 + s.w, b.y1 + s.w); if (n) c += 5 + n * 0.25; }
      for (const m of marks) if (m.s.id !== id && m.x0 < b.x1 && m.x1 > b.x0 && m.y0 < b.y1 && m.y1 > b.y0) c += 14;
      for (const o of boxes) if (o.id !== id && o.x0 < b.x1 && o.x1 > b.x0 && o.y0 < b.y1 && o.y1 > b.y0) c += 9 + 0.03 * (Math.min(o.x1, b.x1) - Math.max(o.x0, b.x0)) * (Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0));
    }
    return c;
  };
  const drop = id => { for (let i = boxes.length; i--;) if (boxes[i].id === id) boxes.splice(i, 1); };
  /* Liniennummern an den Endstationen */
  if (set.badges) for (const m of L.M.values()) {
    if (!m.ends.length) continue;
    const it = m.ends.map(e => ({ li: e.li, ...badgeBox(doc, doc.lines[e.li]) })), g = 3, out = m.ends.reduce((a, e) => ({ x: a.x + e.out.x, y: a.y + e.out.y }), { x: 0, y: 0 }), ol = Math.hypot(out.x, out.y) || 1;
    let best = null;
    for (let k = 0; k < 8; k++) {
      const d = { x: Math.cos(k * Math.PI / 4), y: Math.sin(k * Math.PI / 4) }, hor = Math.abs(d.x) > 0.9;
      const W = hor ? it.reduce((a, b) => a + b.w + g, -g) : Math.max(...it.map(b => b.w)), H = hor ? it[0].h : it.reduce((a, b) => a + b.h + g, -g);
      const hx = (m.x1 - m.x0) / 2 + 5 + W / 2, hy = (m.y1 - m.y0) / 2 + 5 + H / 2, q = Math.abs(d.x) > 0.5 && Math.abs(d.y) > 0.5 ? 0.86 : 1;
      const cx = m.cx + Math.sign(R1(d.x)) * hx * q, cy = m.cy + Math.sign(R1(d.y)) * hy * q, b = { id: 'b' + m.s.id, x0: cx - W / 2, x1: cx + W / 2, y0: cy - H / 2, y1: cy + H / 2 };
      const c = cost([b], m.s.id) + 3 * (1 - (d.x * out.x + d.y * out.y) / ol); if (!best || c < best.c) best = { c, b, hor, cx, cy, W, H };
    }
    let p = best.hor ? best.b.x0 : best.b.y0;
    it.forEach(b => { L.badges.push({ li: b.li, x: best.hor ? p + b.w / 2 : best.cx, y: best.hor ? best.cy : p + b.h / 2, ...{ w: b.w, h: b.h, f: b.f } }); p += (best.hor ? b.w : b.h) + g; });
    boxes.push(best.b);
  }
  /* Ringlinien haben kein Ende: Nummer auf den längsten Abschnitt */
  if (set.badges) doc.lines.forEach((l, li) => {
    if (LW.ends(l).length) return; let best = null;
    for (const p of L.paths) if (p.li === li) for (let i = 1; i < p.pts.length; i++) { const d = LW.dist(p.pts[i], p.pts[i - 1]); if (!best || d > best.d) best = { d, x: (p.pts[i].x + p.pts[i - 1].x) / 2, y: (p.pts[i].y + p.pts[i - 1].y) / 2 }; }
    if (best) { const b = badgeBox(doc, l); L.badges.push({ li, x: best.x, y: best.y, w: b.w, h: b.h, f: b.f }); boxes.push({ id: 'b' + l.id, x0: best.x - b.w / 2, x1: best.x + b.w / 2, y0: best.y - b.h / 2, y1: best.y + b.h / 2 }); }
  });
  /* Nummern unterwegs: am längsten freien Stück, in Bündeln nebeneinander versetzt */
  doc.lines.forEach((l, li) => {
    if (!l.mid) return; let best = null;
    for (const t of L.atoms.values()) { const i = t.use.findIndex(u => u.li === li); if (i < 0) continue; const len = LW.dist(t.p, t.q); if (!best || len > best.len) best = { t, i, len, u: t.use[i] }; } if (!best) return;
    const b = badgeBox(doc, l), t = best.t, d = V(t.p, t.q), o = best.u.off * t.o, M = t.use.map(u => doc.lines[u.li].mid), n = M.filter(Boolean).length, q = M.slice(0, best.i).filter(Boolean).length, c = Math.min(b.w + 6, best.len / n), e = best.len / 2 + (q - (n - 1) / 2) * c;
    const x = t.p.x + d.x * e - d.y * o, y = t.p.y + d.y * e + d.x * o; L.badges.push({ li, x, y, w: b.w, h: b.h, f: b.f }); boxes.push({ id: 'm' + l.id, x0: x - b.w / 2, x1: x + b.w / 2, y0: y - b.h / 2, y1: y + b.h / 2 });
  });
  const make = (m0, pos) => {
    const p0 = m0.s, m = { s: p0, type: m0.type, cx: m0.cx, cy: m0.cy, x0: Math.min(m0.x0, p0.x - m0.bx), x1: Math.max(m0.x1, p0.x + m0.bx), y0: Math.min(m0.y0, p0.y - m0.by), y1: Math.max(m0.y1, p0.y + m0.by) };
    const s = m.s, noI = set.hide.includes('icons'), rows = s.name.split('\n'), nr = rows.length, ws = rows.map(t => LW.measure(t, fs, s.bold, set.font)), ic = fs * 1.08, iw = noI ? 0 : s.icons.length * (ic + 2) + (s.icons.length && rows[nr - 1] ? 3 : 0);
    ws[nr - 1] += iw; if (s.sub) s.sub.split('\n').forEach(t => { rows.push(t); ws.push(LW.measure(t, fs * 0.78, false, set.font)); }); const W = Math.max(...ws), H = nr * lh + (rows.length - nr) * lh * 0.8, g = 5;
    let x, y, al = 0, rot = 0, bs; // al: 0 links, .5 Mitte, 1 rechts; x,y = Bezugspunkt oben
    const dg = m.type === 'none' ? 3 : 2;
    switch (pos) {
      case 'E': x = m.x1 + g; y = m.cy - H / 2; break;
      case 'W': x = m.x0 - g; y = m.cy - H / 2; al = 1; break;
      case 'N': x = m.cx; y = m.y0 - g + 1 - H; al = 0.5; break;
      case 'S': x = m.cx; y = m.y1 + g - 2; al = 0.5; break;
      case 'NE': x = m.x1 + dg - 2; y = m.y0 - H + 2; break;
      case 'SE': x = m.x1 + dg - 2; y = m.y1 - 2; break;
      case 'NW': x = m.x0 - dg + 2; y = m.y0 - H + 2; al = 1; break;
      case 'SW': x = m.x0 - dg + 2; y = m.y1 - 2; al = 1; break;
      case 'NER': x = m.cx + 2; y = m.y0 - g; rot = -45; break;
      case 'SER': x = m.cx + 2; y = m.y1 + g; rot = 45; break;
      case 'SWR': x = m.cx - 2; y = m.y1 + g; rot = -45; al = 1; break;
      case 'NWR': x = m.cx - 2; y = m.y0 - g; rot = 45; al = 1; break;
      default: x = s.x + s.lx; y = s.y + s.ly - H / 2; al = s.lx < -6 && Math.abs(s.lx) > Math.abs(s.ly) * 0.4 ? 1 : 0;
    }
    if (rot) {
      const c = Math.cos(rot * Math.PI / 180), n = Math.sin(rot * Math.PI / 180), k = Math.max(1, Math.round(W / H)), dir = al ? -1 : 1; bs = [];
      for (let i = 0; i < k; i++) { const t = dir * (i + 0.5) * W / k, h = H * 0.62; bs.push({ id: s.id, x0: x + c * t - h, x1: x + c * t + h, y0: y + n * t - h, y1: y + n * t + h }); }
    } else { const X = x - W * al; bs = [{ id: s.id, x0: X, x1: X + W, y0: y + 1, y1: y + H - 1 }]; }
    return { pos, x, y, al, rot, rows, nr, ws, W, H, iw, ic, bs, s };
  };
  const PREF = [['E', 0], ['W', 0.5], ['N', 0.9], ['S', 1], ['NE', 0.7], ['SE', 0.7], ['NW', 0.9], ['SW', 0.9], ['NER', 5], ['SER', 5.4], ['SWR', 5.4], ['NWR', 5.6]];
  const nb = new Map(); doc.lines.forEach(l => l.routes.forEach(r => r.forEach((s, i) => { if (!nb.has(s)) nb.set(s, new Set()); if (i) { nb.get(s).add(r[i - 1]); } if (r[i + 1]) nb.get(s).add(r[i + 1]); })));
  const order = [...new Set([...doc.lines.flatMap(l => l.routes.flat()), ...doc.stations.map(s => s.id)])].map(i => L.M.get(i)).filter(m => m && !m.s.hide && !set.hide.includes('names') && (m.s.name.trim() || m.s.icons.length));
  const put = (m, l) => { drop(m.s.id); boxes.push(...l.bs); L.labels.set(m.s.id, l); };
  order.filter(m => m.s.label !== 'auto').forEach(m => put(m, make(m, m.s.label)));
  const auto = order.filter(m => m.s.label === 'auto');
  for (let pass = 0; pass < 3; pass++) for (const m of auto) {
    let best = null; const near = [...(nb.get(m.s.id) || [])].map(i => L.labels.get(i)?.pos).filter(Boolean);
    for (const [pos, c0] of PREF) { const p0 = c0 - 0.45 * near.filter(p => p === pos).length; if (best && p0 >= best.c) continue; const l = make(m, pos), c = p0 + cost(l.bs, m.s.id, best ? best.c - p0 : Infinity); if (!best || c < best.c) best = { c, l }; }
    put(m, best.l);
  }
}
LW.V = V;
if (typeof module !== 'undefined') module.exports = LW;
})(typeof window !== 'undefined' ? window : globalThis);
