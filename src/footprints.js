// Buildings and forest from Overture Maps. Buildings are OpenStreetMap's plus outlines traced from
// aerial images, and forest is read from satellites, so places few volunteers have mapped look right too.
const BUCKET = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/';
const REACH = 160, MOST = 700;

const get = async (url, from, size) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(25000), ...(size ? { headers: { Range: `bytes=${from}-${from + size - 1}` } } : {}) });
  if (!res.ok) throw new Error(`building server answered ${res.status}`);
  if (size && res.status !== 206) throw new Error('building server ignored the range');
  return res.arrayBuffer();
};
const unzip = async (buf) => new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

/** Reads protocol-buffer numbers; big ones stay exact up to 2^53. */
class Reader {
  constructor(b, i = 0, end = b.length) { this.b = b; this.i = i; this.end = end; }

  num() { let v = 0, m = 1, c; do { c = this.b[this.i++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; }

  /** Calls f(field, value) with a number, or a Reader over nested bytes. */
  each(f) {
    while (this.i < this.end) {
      const t = this.num(), kind = t & 7;
      if (kind === 0) f(t >> 3, this.num());
      else if (kind === 2) { const n = this.num(), at = this.i; this.i += n; f(t >> 3, new Reader(this.b, at, at + n)); } else {
        const v = new DataView(this.b.buffer, this.b.byteOffset + this.i), wide = kind === 1; this.i += wide ? 8 : 4;
        f(t >> 3, wide ? v.getFloat64(0, true) : v.getFloat32(0, true));
      }
    }
  }

  text() { return new TextDecoder().decode(this.b.subarray(this.i, this.end)); }
}

/** Where tile z/x/y sits along the Hilbert curve that PMTiles is ordered by. */
export function tileId(z, x, y) {
  let id = (4 ** z - 1) / 3;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = x & s ? 1 : 0, ry = y & s ? 1 : 0;
    id += s * s * ((3 * rx) ^ ry);
    if (!ry) { if (rx) { x = s - 1 - (x & (s - 1)); y = s - 1 - (y & (s - 1)); } [x, y] = [y, x]; }
  }
  return id;
}

export function readDirectory(bytes) {
  const r = new Reader(bytes), n = r.num(), list = Array.from({ length: n }, () => ({})); let id = 0;
  for (const e of list) e.id = id += r.num();
  for (const e of list) e.run = r.num();
  for (const e of list) e.size = r.num();
  list.forEach((e, i) => { const v = r.num(); e.at = v ? v - 1 : list[i - 1].at + list[i - 1].size; });
  return list;
}

/** Outlines in one layer of a vector tile, as fractions of the tile. */
export function readTile(bytes, wanted) {
  const out = [];
  new Reader(bytes).each((f, layer) => {
    if (f !== 3) return;
    let name = '', extent = 4096; const keys = [], values = [], features = [];
    layer.each((k, v) => {
      if (k === 1) name = v.text(); else if (k === 2) features.push(v); else if (k === 3) keys.push(v.text()); else if (k === 5) extent = v;
      else if (k === 4) { let q; v.each((t, x) => { q = t === 1 ? x.text() : t === 6 ? (x % 2 ? -(x + 1) / 2 : x / 2) : t === 7 ? !!x : x; }); values.push(q); }
    });
    if (name !== wanted) return;
    for (const feature of features) {
      let id = 0, type = 0, shape; const tags = {};
      feature.each((k, v) => {
        if (k === 1) id = v; else if (k === 3) type = v; else if (k === 4) shape = v;
        else if (k === 2) while (v.i < v.end) { const a = v.num(); tags[keys[a]] = values[v.num()]; }
      });
      if (type !== 3 || !shape) continue;
      let x = 0, y = 0, ring = []; const rings = [], step = () => { const v = shape.num(); return v % 2 ? -(v + 1) / 2 : v / 2; };
      while (shape.i < shape.end) {
        const c = shape.num(), n = c >> 3;
        if ((c & 7) === 7) { rings.push(ring); ring = []; } else for (let i = 0; i < n; i++) { x += step(); y += step(); ring.push([x / extent, y / extent]); }
      }
      // Outer rings turn one way, and the holes that follow them the other.
      for (const pts of rings) { let area = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; }); if (pts.length < 3) continue; if (area > 0) out.push({ id: tags.id ?? id, tags, pts, holes: [], area }); else out[out.length - 1]?.holes.push(pts); }
    }
  });
  return out;
}

let release;
/** The newest release. They are kept for only two months, so the name cannot be written down here. */
const newest = () => (release ??= get(`${BUCKET}?list-type=2&prefix=tiles/&delimiter=/`).then((b) => {
  const name = [...new TextDecoder().decode(b).matchAll(/tiles\/(\d{4}-\d\d-\d\d\.\d+)\//g)].map((m) => m[1]).sort().pop();
  if (!name) throw new Error('no building data found');
  return name;
}).catch((e) => { release = null; throw e; }));

/** Calls each(outline) for one layer of the tiles along the route, with outlines in route metres. */
async function outlines(route, file, layer, z, pad, each) {
  const url = `${BUCKET}tiles/${await newest()}/${file}.pmtiles`, head = await get(url, 0, 16384), view = new DataView(head), num = (i) => Number(view.getBigUint64(i, true));
  const root = readDirectory(await unzip(head.slice(num(8), num(8) + num(16)))), leaves = num(40), data = num(56), known = new Map();
  const find = async (id) => {
    let list = root;
    for (let depth = 0; depth < 4; depth++) {
      const e = list.findLast((q) => q.id <= id);
      if (!e) return null;
      if (e.run) return id < e.id + e.run ? e : null;
      if (!known.has(e.at)) known.set(e.at, get(url, leaves + e.at, e.size).then(unzip).then(readDirectory));
      list = await known.get(e.at);
    }
    return null;
  };
  const n = 2 ** z, tiles = new Map();
  for (const p of route.geo) {
    const x = ((p.lon + 180) / 360) * n, y = ((1 - Math.asinh(Math.tan((p.lat * Math.PI) / 180)) / Math.PI) / 2) * n;
    for (const a of [-pad, pad]) for (const b of [-pad, pad]) { const t = [Math.floor(x + a), Math.floor(y + b)]; tiles.set(t.join(), t); }
  }
  if (tiles.size > 60) throw new Error('the route covers too large an area');
  const queue = [...tiles.values()];
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (queue.length) {
      const [tx, ty] = queue.pop(), e = await find(tileId(z, tx, ty));
      if (!e) continue;
      const place = ([u, v]) => route.project({ lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + v)) / n))) * 180) / Math.PI, lon: ((tx + u) / n) * 360 - 180 });
      const list = readTile(await unzip(await get(url, data + e.at, e.size)), layer), seen = new Map();
      for (const b of list) { const part = seen.get(b.id) ?? 0; seen.set(b.id, part + 1); each(b, part, place); }
    }
  }));
}

export async function fetchBuildings(route) {
  // Tiles overlap a little and cut what crosses their edge, so keep the most complete copy.
  const best = new Map();
  await outlines(route, 'buildings', 'building', 14, 0.12, (b, part, place) => {
    const key = `${b.id}/${part}`;
    if ((best.get(key)?.area ?? 0) < b.area) best.set(key, { tags: b.tags, area: b.area, pts: b.pts.map(place) });
  });
  return nearRoute([...best.values()], route);
}

export async function fetchForest(route) {
  const out = [];
  await outlines(route, 'base', 'land_cover', 13, 0.12, (f, part, place) => { if (f.tags.subtype === 'forest') out.push({ pts: f.pts.map(place), holes: f.holes.map((h) => h.map(place)) }); });
  return out;
}

/** The closest buildings to the course, in the shape the map uses. */
export function nearRoute(list, route) {
  const near = [];
  for (const { pts, tags } of list) {
    if (tags.is_underground === true || tags.is_underground === 1) continue;
    let d = Infinity;
    for (let i = 0; i < route.n; i += 2) for (const p of pts) d = Math.min(d, (p.x - route.x[i]) ** 2 + (p.z - route.z[i]) ** 2);
    if (d > REACH ** 2) continue;
    const small = /garage|shed|carport/.test(`${tags.class ?? ''}`);
    // Heights guessed from aerial images can be wildly off, so only trust modest ones.
    const guessed = /ML/.test(tags['@height_source'] ?? '') ? 12 : 400;
    near.push({ d, pts, height: Math.min(tags.height || tags.num_floors * 3.2 || (small ? 3 : 6.5), guessed) });
  }
  return near.sort((a, b) => a.d - b.d).slice(0, MOST).map(({ pts, height }) => ({ pts, height }));
}
