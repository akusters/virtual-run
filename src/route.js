// Routes: GPX parsing, resampling to an even spacing, and lookups by distance.
// Local coordinates are metres: x = east, z = south.

export const STEP = 5;
const R = 6371000, RAD = Math.PI / 180;

export function parseGPX(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('That file is not a readable GPX file.');
  const all = (n) => [...doc.getElementsByTagNameNS('*', n)];
  const nodes = all('trkpt').length ? all('trkpt') : all('rtept');
  const points = nodes.map((n) => {
    const e = n.getElementsByTagNameNS('*', 'ele')[0], t = n.getElementsByTagNameNS('*', 'time')[0];
    return {
      lat: parseFloat(n.getAttribute('lat')),
      lon: parseFloat(n.getAttribute('lon')),
      ele: e ? parseFloat(e.textContent) : NaN,
      t: t ? Date.parse(t.textContent) / 1000 : NaN,
    };
  }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (points.length < 2) throw new Error('No route found in that GPX file.');
  const name = all('trk').concat(all('rte'))
    .flatMap((t) => [...t.children]).find((c) => c.localName === 'name')?.textContent.trim();
  return { name: name || 'Imported route', points };
}

/** Race file: { format, races: [{ name, date, points: [[lat, lon, ele, seconds], ...] }] } */
export function parseRaces(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('That file is not a readable race file.'); }
  if (data?.format !== 'virtual-run-races' || !Array.isArray(data.races) || !data.races.length
    || !data.races.every((r) => typeof r.name === 'string' && Array.isArray(r.points) && r.points.length > 1)) {
    throw new Error('That is not a Virtual Run race file.');
  }
  return data.races;
}

export function raceRoute(race) {
  const route = buildRoute({ name: race.name, points: race.points.map(([lat, lon, ele, t]) => ({ lat, lon, ele, t })) });
  const past = (Array.isArray(race.past) ? race.past : []).map((r) => { const pace = pastPace(r?.run, route.length); return pace && { date: String(r.date), pace }; }).filter(Boolean);
  return Object.assign(route, { date: String(race.date ?? ''), past });
}

/**
 * Pacing of an earlier run of the same race, from [metres, seconds] pairs. Watches never measure a
 * course quite the same twice, so progress is stretched to run from this route's start to its finish.
 */
export function pastPace(run, length) {
  if (!Array.isArray(run) || run.length < 2 || !run.every((p, i) => Number.isFinite(p?.[0]) && Number.isFinite(p[1]) && (!i || (p[0] >= run[i - 1][0] && p[1] >= run[i - 1][1])))) return null;
  const [d0, t0] = run[0], [d1, t1] = run[run.length - 1];
  if (!(d1 > d0 && t1 > t0)) return null;
  const D = run.map((p) => ((p[0] - d0) / (d1 - d0)) * length), T = run.map((p) => p[1] - t0);
  const read = (from, to, v) => {
    if (v <= from[0]) return to[0];
    if (v >= from[from.length - 1]) return to[to.length - 1];
    let a = 0, b = from.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (from[m] <= v) a = m; else b = m; }
    return to[a] + ((to[b] - to[a]) * (v - from[a])) / (from[b] - from[a] || 1);
  };
  return { total: t1 - t0, timeAt: (d) => read(D, T, d), distanceAt: (t) => read(T, D, t) };
}

export function makeProjection(points) {
  let lat0 = 0, lon0 = 0;
  for (const p of points) { lat0 += p.lat / points.length; lon0 += p.lon / points.length; }
  const k = Math.cos(lat0 * RAD);
  return ({ lat, lon }) => ({ x: (lon - lon0) * RAD * R * k, z: -(lat - lat0) * RAD * R });
}

export function buildRoute({ name, points }) {
  const project = makeProjection(points);
  const route = buildLocal(name, points.map((p) => ({ ...project(p), y: p.ele, t: p.t })));
  return Object.assign(route, { project, geo: points });
}

function smooth(a, radius, closed) {
  if (radius < 1) return Float64Array.from(a);
  const n = a.length, out = new Float64Array(n), s2 = (radius / 2) ** 2 * 2;
  for (let i = 0; i < n; i++) {
    let sum = 0, w = 0;
    for (let k = -radius; k <= radius; k++) {
      let j = i + k;
      if (closed) j = (j + (n - 1)) % (n - 1); // last sample repeats the first
      if (j < 0 || j >= n) continue;
      const g = Math.exp(-(k * k) / s2);
      sum += a[j] * g; w += g;
    }
    out[i] = sum / w;
  }
  return out;
}

/**
 * GPS puts the way out and the way back a few metres apart. Pull later passes onto the
 * first one so they share a single road. Returns 1 for every sample on a repeated stretch.
 */
function mergeRepeats(x, z, n) {
  const C = 14, cells = new Map(), key = (i, j) => i * 1000003 + j, repeat = new Uint8Array(n);
  const ox = new Float64Array(n), oz = new Float64Array(n), px = Float64Array.from(x), pz = Float64Array.from(z);
  const dir = (i) => { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), u = px[b] - px[a], v = pz[b] - pz[a], l = Math.hypot(u, v) || 1; return [u / l, v / l]; };
  const LAG = 16; // samples: ignore the stretch just behind
  for (let i = 0; i < n; i++) {
    const k = i - LAG;
    if (k >= 0 && !repeat[k]) { const q = key(Math.floor(px[k] / C), Math.floor(pz[k] / C)); if (!cells.has(q)) cells.set(q, []); cells.get(q).push(k); }
    const cx = Math.floor(px[i] / C), cz = Math.floor(pz[i] / C), [u, v] = dir(i);
    let best = 12 * 12, hit = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of cells.get(key(cx + a, cz + b)) ?? []) {
      const d = (px[j] - px[i]) ** 2 + (pz[j] - pz[i]) ** 2;
      if (d < best) { const [s, t] = dir(j); if (Math.abs(s * u + t * v) > 0.8) { best = d; hit = j; } }
    }
    if (hit < 0) continue;
    // Shift sideways only; moving along the path would change the pace of the camera.
    const [s, t] = dir(hit), side = (px[hit] - px[i]) * -t + (pz[hit] - pz[i]) * s;
    ox[i] = -t * side; oz[i] = s * side; repeat[i] = 1;
  }
  const sx = smooth(ox, 5, false), sz = smooth(oz, 5, false);
  for (let i = 0; i < n; i++) { x[i] += sx[i]; z[i] += sz[i]; }
  return repeat;
}

export function buildLocal(name, raw) {
  // Drop repeated points, then fill missing elevations from the previous known one.
  const hasElevation = raw.some((p) => Number.isFinite(p.y));
  let lastY = raw.find((p) => Number.isFinite(p.y))?.y ?? 0;
  // Times are only usable when every point has one and they never run backwards.
  const timed = raw.every((p, i) => Number.isFinite(p.t) && (!i || p.t >= raw[i - 1].t)) && raw[raw.length - 1].t > raw[0].t;
  const pts = [];
  for (const p of raw) {
    if (Number.isFinite(p.y)) lastY = p.y;
    const q = pts[pts.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.z - q.z) > 0.5) pts.push({ x: p.x, z: p.z, y: lastY, t: p.t });
    else if (timed && pts.length > 1) q.t = p.t; // standing still still costs time
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  const length = cum[cum.length - 1];
  if (!(length >= 100)) throw new Error('That route is too short to run (under 100 m).');

  const n = Math.round(length / STEP) + 1, step = length / (n - 1);
  const X = [], Y = [], Z = [], T = [];
  for (let i = 0, s = 0; i < n; i++) {
    const d = i * step;
    while (s < pts.length - 2 && cum[s + 1] < d) s++;
    const t = Math.min(1, (d - cum[s]) / (cum[s + 1] - cum[s]));
    const a = pts[s], b = pts[s + 1];
    X.push(a.x + (b.x - a.x) * t); Y.push(a.y + (b.y - a.y) * t); Z.push(a.z + (b.z - a.z) * t);
    if (timed) T.push(a.t + (b.t - a.t) * t - pts[0].t);
  }
  const closed = length > 400 && Math.hypot(X[0] - X[n - 1], Z[0] - Z[n - 1]) < 40;
  if (closed) { X[n - 1] = X[0]; Y[n - 1] = Y[0]; Z[n - 1] = Z[0]; }
  // GPS jitter is a few metres sideways, but tens of metres long in elevation.
  const x = smooth(X, 5, closed), z = smooth(Z, 5, closed), y = smooth(Y, 12, closed);

  const repeat = mergeRepeats(x, z, n);

  let gain = 0;
  for (let i = 1; i < n; i++) gain += Math.max(0, y[i] - y[i - 1]);

  const lookup = (a, d) => {
    let f = (closed ? ((d % length) + length) % length : Math.max(0, Math.min(length, d))) / step;
    const i = Math.min(n - 2, Math.floor(f));
    f -= i;
    return a[i] + (a[i + 1] - a[i]) * f;
  };
  const ghost = timed && {
    total: T[n - 1],
    /** Seconds the recorded run took to reach d. */
    timeAt(d) {
      const f = Math.max(0, Math.min(n - 1, d / step)), i = Math.min(n - 2, Math.floor(f));
      return T[i] + (T[i + 1] - T[i]) * (f - i);
    },
    /** How far the recorded run had got after t seconds. */
    distanceAt(t) {
      if (t <= 0) return 0;
      if (t >= T[n - 1]) return length;
      let a = 0, b = n - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; }
      return (a + (t - T[a]) / (T[b] - T[a])) * step;
    },
  };
  return {
    ghost: ghost || null,
    name, length, n, step, x, y, z, closed, repeat, gain, hasElevation,
    at: (d) => ({ x: lookup(x, d), y: lookup(y, d), z: lookup(z, d) }),
    // Average percent grade over the stretch starting at d.
    grade(d, span = 40) {
      const end = closed ? d + span : Math.min(length, d + span);
      const start = end - span;
      return ((lookup(y, end) - lookup(y, start)) / span) * 100;
    },
  };
}

// Built-in invented 5K, so the app can be tried with no file.
export function sampleRoute() {
  const shape = [];
  for (let i = 0; i <= 400; i++) {
    const a = (i / 400) * Math.PI * 2;
    const r = 1 + 0.22 * Math.sin(2 * a + 0.6) + 0.13 * Math.sin(3 * a) + 0.05 * Math.sin(7 * a);
    shape.push({ x: Math.cos(a) * r, z: Math.sin(a) * r * 0.8, y: 14 * Math.sin(a - 1) + 6 * Math.sin(3 * a + 2) });
  }
  let len = 0;
  for (let i = 1; i < shape.length; i++) len += Math.hypot(shape[i].x - shape[i - 1].x, shape[i].z - shape[i - 1].z);
  const k = 5000 / len;
  return buildLocal('Sample 5K loop', shape.map((p) => ({ x: p.x * k, z: p.z * k, y: p.y + 30 })));
}
