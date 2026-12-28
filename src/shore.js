// Piers, breakwaters, fences, hedges, walls and benches from map data.
import * as THREE from 'three';

/** Collects boxes and prisms into one mesh per material. */
class Heap {
  constructor() { this.pos = []; this.col = []; this.c = new THREE.Color(); }

  tri(a, b, c, colour) { this.c.setHex(colour); for (const p of [a, b, c]) { this.pos.push(...p); this.col.push(this.c.r, this.c.g, this.c.b); } }

  quad(a, b, c, d, colour) { this.tri(a, b, c, colour); this.tri(a, c, d, colour); }

  /** A bar from a to b, w wide and h high, whose underside follows the two ends. */
  bar(a, b, w, h, colour, taper = 1) {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = (-(b[2] - a[2]) / l) * w / 2, nz = ((b[0] - a[0]) / l) * w / 2, t = taper;
    const at = (p, s, up) => [p[0] + nx * s * (up ? t : 1), p[1] + (up ? h : 0), p[2] + nz * s * (up ? t : 1)];
    this.quad(at(a, 1, 1), at(b, 1, 1), at(b, -1, 1), at(a, -1, 1), colour);
    for (const s of [1, -1]) this.quad(at(a, s, 0), at(b, s, 0), at(b, s, 1), at(a, s, 1), colour);
    for (const p of [a, b]) this.quad(at(p, 1, 0), at(p, -1, 0), at(p, -1, 1), at(p, 1, 1), colour);
  }

  mesh(material) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true;
    return m;
  }
}

/** Cut a line into short pieces: [x0, z0, x1, z1]. */
function* pieces(pts, step) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 0; k < n; k++) yield [a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, a.x + ((b.x - a.x) * (k + 1)) / n, a.z + ((b.z - a.z) * (k + 1)) / n];
  }
}

const mix = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

/** height(x, z) is the land, surface(x, z) the water level or NaN, clear(x, z) false on the course itself. */
export function buildShore(map, { height, surface, clear, material }) {
  const heap = new Heap();
  const deck = (x, z, above) => { const w = surface(x, z), h = height(x, z); return w === w ? Math.max(w + above, h + 0.08) : h + 0.15; };
  for (const p of map.piers) {
    const rocks = p.kind === 'rocks', above = rocks ? 1.5 : 0.8, wood = 0x8f8371;
    if (p.closed) {
      if (!rocks && !p.pts.some((q) => surface(q.x, q.z) === surface(q.x, q.z))) continue;
      const mid = p.pts.reduce((a, q) => [a[0] + q.x / p.pts.length, a[1] + q.z / p.pts.length], [0, 0]), y = deck(mid[0], mid[1], above);
      for (const t of THREE.ShapeUtils.triangulateShape(p.pts.map((q) => new THREE.Vector2(q.x, q.z)), [])) heap.tri(...t.map((i) => [p.pts[i].x, y, p.pts[i].z]), rocks ? 0x9b9a94 : wood);
      p.pts.forEach((a, i) => { const b = p.pts[(i + 1) % p.pts.length]; heap.quad([a.x, y - (rocks ? 4 : 0.3), a.z], [b.x, y - (rocks ? 4 : 0.3), b.z], [b.x, y, b.z], [a.x, y, a.z], rocks ? 0x85847e : 0x6f6555); });
      if (rocks) edgeRocks([...p.pts, p.pts[0]], y - 0.7, 2.2);
      continue;
    }
    if (rocks) {
      for (const [x0, z0, x1, z1] of pieces(p.pts, 6)) { const y = deck((x0 + x1) / 2, (z0 + z1) / 2, above); heap.bar([x0, y - 4, z0], [x1, y - 4, z1], p.width + 5, 4, 0x8f8e88, p.width / (p.width + 5)); }
      edgeRocks(p.pts, NaN, p.width + 2);
    } else for (const [x0, z0, x1, z1] of pieces(p.pts, 4)) {
      if (![[x0, z0], [x1, z1]].some(([x, z]) => surface(x, z) === surface(x, z))) continue; // no dock without water
      const y = deck((x0 + x1) / 2, (z0 + z1) / 2, above); heap.bar([x0, y - 0.18, z0], [x1, y - 0.18, z1], p.width, 0.18, mix(x0, z0) > 0.5 ? wood : 0x857a69);
      if (surface(x0, z0) === surface(x0, z0)) heap.bar([x0, y - 2.5, z0], [x0 + 0.18, y - 2.5, z0], 0.18, 2.9, 0x5f574a);
    }
  }
  function edgeRocks(pts, level, spread) {
    for (const [x0, z0, x1, z1] of pieces(pts, 1.7)) {
      const l = Math.hypot(x1 - x0, z1 - z0) || 1, u = (x1 - x0) / l, v = (z1 - z0) / l, o = (mix(x0, z1) - 0.5) * spread, r = 0.45 + mix(z0, x1) * 0.6, x = x0 - v * o, z = z0 + u * o;
      const y = (level === level ? level : deck(x0, z0, 1.5) - 0.7 * Math.abs(o) / (spread / 2)) - 0.1, tone = [0x9d9b94, 0x8a8882, 0xaaa79e, 0x7c7a74][Math.floor(mix(x1, z0) * 4)], k = [];
      for (let i = 0; i < 5; i++) { const a = i * 1.2566 + r * 7; k.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r * 0.8]); }
      const top = [x + (mix(x, z) - 0.5) * r, y + r * 0.95, z]; k.forEach((q, i) => heap.tri(q, k[(i + 1) % 5], top, tone));
    }
  }
  for (const b of map.barriers) {
    const fence = b.kind === 'fence', tall = b.height || (fence ? 1.25 : b.kind === 'hedge' ? 1.4 : 0.9);
    for (const [x0, z0, x1, z1] of pieces(b.pts, 2.4)) {
      if (!clear(x0, z0) || !clear(x1, z1)) continue;
      const y0 = height(x0, z0), y1 = height(x1, z1);
      if (fence) {
        heap.bar([x0 - 0.04, y0 - 0.2, z0], [x0 + 0.04, y0 - 0.2, z0], 0.08, tall + 0.25, 0x6b6257);
        for (const f of [0.4, 0.92]) heap.bar([x0, y0 + tall * f - 0.04, z0], [x1, y1 + tall * f - 0.04, z1], 0.035, 0.09, 0x81776a);
      } else if (b.kind === 'hedge') heap.bar([x0, y0 - 0.2, z0], [x1, y1 - 0.2, z1], 0.95, tall + 0.2, mix(x0, z0) > 0.5 ? 0x3f5a2a : 0x466331, 0.82);
      else heap.bar([x0, y0 - 0.3, z0], [x1, y1 - 0.3, z1], 0.35, tall + 0.3, mix(x0, z0) > 0.5 ? 0x9a958a : 0xa49f93);
    }
  }
  for (const b of map.benches) {
    if (!clear(b.x, b.z)) continue;
    const a = ((180 - (b.direction || 0)) * Math.PI) / 180, u = Math.cos(a), v = -Math.sin(a), f = [Math.sin(a), Math.cos(a)], y = height(b.x, b.z);
    const at = (along, out, h) => [b.x + u * along + f[0] * out, y + h, b.z + v * along + f[1] * out];
    for (const o of [-0.16, 0, 0.16]) heap.bar(at(-0.8, o, 0.43), at(0.8, o, 0.43), 0.13, 0.04, 0x8a6a45);
    for (const h of [0.6, 0.76]) heap.bar(at(-0.8, -0.27, h), at(0.8, -0.27, h), 0.04, 0.12, 0x8a6a45);
    for (const s of [-0.65, 0.65]) { heap.bar(at(s, -0.24, -0.1), at(s, 0.2, -0.1), 0.06, 0.53, 0x2d3133); heap.bar(at(s, -0.3, 0.4), at(s, -0.25, 0.4), 0.06, 0.48, 0x2d3133); }
  }
  return heap.mesh(material);
}
