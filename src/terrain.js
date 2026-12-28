// Real land heights and large water, from the public Terrain Tiles data set on AWS.
import { keptBytes } from './kept.js';
const Z = 13, SIZE = 256, MAX_TILES = 90, REACH = 1100; // metres of land wanted either side of the route
const URL_BASE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

const toPixel = (lat, lon) => {
  const n = 2 ** Z * SIZE;
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n];
};

const FLAT = 0.0045; // one step of the data's own precision, in metres

/** Lakes and wide rivers are perfectly level in elevation data. Returns their level per pixel, NaN on land. */
export function findWater(h, w, metresPerPixel) {
  const level = new Float32Array(h.length).fill(NaN), seen = new Uint8Array(h.length), px = metresPerPixel ** 2;
  const around = (i) => [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w < h.length ? i + w : -1];
  const bodies = [];
  for (let s = 0; s < h.length; s++) {
    if (seen[s] || !(Math.abs(h[s] - h[s + 1]) < FLAT && Math.abs(h[s] - h[s + w]) < FLAT)) continue;
    const body = [s], at = h[s]; seen[s] = 1;
    for (let k = 0; k < body.length; k++) for (const j of around(body[k])) {
      if (j >= 0 && !seen[j] && Math.abs(h[j] - h[body[k]]) < FLAT && Math.abs(h[j] - at) < 0.3) { seen[j] = 1; body.push(j); }
    }
    if (body.length * px < 40000) continue;
    // Great Lakes tiles switch to the lake bed offshore, so big water also claims what lies below it.
    if (body.length * px > 2e6) {
      const member = new Uint8Array(h.length); for (const i of body) member[i] = 1;
      for (let k = 0; k < body.length; k++) for (const j of around(body[k])) if (j >= 0 && !member[j] && h[j] < at + 0.03) { member[j] = seen[j] = 1; body.push(j); }
    }
    bodies.push({ body, at });
  }
  // A level city block looks just like a pond here, but it stands above the lake or river. Mapped ponds are drawn from map data.
  const main = bodies.reduce((a, b) => (b.body.length > (a?.body.length ?? 0) ? b : a), null);
  if (main && main.body.length * px > 1e6) for (const { body, at } of bodies) if (at < main.at + 0.5) for (const i of body) level[i] = at;
  return level;
}

export class Terrain {
  constructor({ h, w, x0, y0, project, metresPerPixel }) {
    Object.assign(this, { h, w, x0, y0 });
    this.level = findWater(h, w, metresPerPixel);
    const sizes = new Map(); for (const v of this.level) if (v === v) sizes.set(v, (sizes.get(v) ?? 0) + 1);
    this.hasWater = sizes.size > 0;
    const main = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0];
    // Low ground behind the shore can read a touch under lake level; lift it so it does not flood.
    if (main !== undefined) for (let i = 0; i < h.length; i++) if (!(this.level[i] === this.level[i]) && h[i] > main - 1.5 && h[i] < main + 0.8) h[i] = main + 0.8;
    // Undo the route's local projection.
    const o = project({ lat: 0, lon: 0 }), one = project({ lat: 1, lon: 1 });
    this.toGeo = (x, z) => [(z - o.z) / (one.z - o.z), (x - o.x) / (one.x - o.x)];
  }

  /** { land, level }: ground height and, if this spot is water, its surface level. Null outside the data. */
  at(x, z) {
    const [px, py] = toPixel(...this.toGeo(x, z)), u = px - this.x0 - 0.5, v = py - this.y0 - 0.5, i = Math.floor(u), j = Math.floor(v), w = this.w;
    if (i < 0 || j < 0 || i >= w - 1 || (j + 1) * w + i + 1 >= this.h.length) return null;
    const a = u - i, b = v - j, k = j * w + i;
    let land = 0, wet = 0, level = NaN;
    for (const [q, f] of [[k, (1 - a) * (1 - b)], [k + 1, a * (1 - b)], [k + w, (1 - a) * b], [k + w + 1, a * b]]) {
      const l = this.level[q];
      if (l === l) { level = l; wet += f; land += f * (l - 2); } else land += f * this.h[q];
    }
    return land === land ? { land, level: wet > 0.5 ? level : NaN, shore: level } : null;
  }
}

async function tile(x, y) {
  const blob = await keptBytes(`${URL_BASE}/${Z}/${x}/${y}.png`, { signal: AbortSignal.timeout(25000) }, (status) => `elevation server answered ${status}`);
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bitmap, 0, 0);
  return g.getImageData(0, 0, SIZE, SIZE).data;
}

export async function fetchTerrain(route) {
  const wanted = new Map(), mid = route.geo[Math.floor(route.geo.length / 2)];
  const metresPerPixel = (40075017 * Math.cos((mid.lat * Math.PI) / 180)) / (2 ** Z * SIZE), pad = REACH / metresPerPixel;
  for (const p of route.geo) {
    const [x, y] = toPixel(p.lat, p.lon);
    for (const a of [-pad, 0, pad]) for (const b of [-pad, 0, pad]) { const t = [Math.floor((x + a) / SIZE), Math.floor((y + b) / SIZE)]; wanted.set(t.join(), t); }
  }
  const list = [...wanted.values()], xs = list.map((t) => t[0]), ys = list.map((t) => t[1]);
  const tx = Math.min(...xs), ty = Math.min(...ys), cols = Math.max(...xs) - tx + 1, rows = Math.max(...ys) - ty + 1;
  if (list.length > MAX_TILES || cols * rows > 200) throw new Error('the route covers too large an area');
  const w = cols * SIZE, h = new Float32Array(w * rows * SIZE).fill(NaN), queue = [...list];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let t; (t = queue.pop());) {
      const d = await tile(...t), ox = (t[0] - tx) * SIZE, oy = (t[1] - ty) * SIZE;
      for (let i = 0; i < SIZE * SIZE; i++) h[(oy + Math.floor(i / SIZE)) * w + ox + (i % SIZE)] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
    }
  }));
  return new Terrain({ h, w, x0: tx * SIZE, y0: ty * SIZE, project: route.project, metresPerPixel });
}

/** Road heights: the shape of the recorded profile, set onto the real land and kept above water. */
export function seatRoute(route, terrain) {
  const n = route.n, off = new Float64Array(n), spots = Array.from({ length: n }, (_, i) => terrain.at(route.x[i], route.z[i]));
  const good = spots.map((s, i) => (s && !(s.level === s.level) ? s.land - route.y[i] : NaN)), known = good.filter((v) => v === v).sort((a, b) => a - b);
  const typical = known.length ? known[known.length >> 1] : 0, R = Math.round(150 / route.step);
  for (let i = 0; i < n; i++) { // the median ignores bridges and stray readings
    const near = []; for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k += 3) if (good[k] === good[k]) near.push(good[k]);
    near.sort((a, b) => a - b); off[i] = near.length ? near[near.length >> 1] : typical;
  }
  const y = new Float64Array(n);
  for (let i = 0, sum = 0, c = 0, a = 0, b = 0; i < n; i++) {
    while (b < n && b <= i + 12) { sum += off[b++]; c++; }
    while (a < i - 12) { sum -= off[a++]; c--; }
    const shore = spots[i]?.shore;
    y[i] = Math.max(route.y[i] + sum / c, shore === shore && shore !== undefined ? shore + 1.2 : -Infinity);
  }
  return y;
}
