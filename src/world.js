// First-person 3D world generated around a route.
import * as THREE from 'three';
import { LIGHTHOUSES } from './landmarks.js';
import { footballTexture, makeFondDuLac, makeLighthouse, makePlants, makeRunner, makeSky, makeTag, makeTextures, makeWater, tuftModel } from './look.js';
import { People } from './people.js';
import { buildShore } from './shore.js';
import { inside } from './osm.js';
import { seatRoute } from './terrain.js';
import { Traffic } from './traffic.js';

const CELL = 10, CHUNK = 16, SIZE = CELL * CHUNK, VIEW = 720; // metres
const REACH = 250, HASH = 50;
const HAZE = 0xc3d3de, SUN = new THREE.Vector3(-0.62, 0.6, 0.42).normalize();
const SAND = new THREE.Color(0.62, 0.54, 0.4);
const LOW = new Set(['course', 'park']); // grass that may still carry trees and short blades
const NEAR = 60; // metres within which plants are drawn as full models

const hash = (a, b, s = 0) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};


/** Tightest rectangle around a footprint, tried along each of its walls. */
function bestBox(pts) {
  let best = null, area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], len = Math.hypot(b.x - a.x, b.z - a.z);
    area += (a.x * b.z - b.x * a.z) / 2;
    if (len < 0.5) continue;
    let ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
    for (const p of pts) { const u = p.x * ux + p.z * uz, v = p.z * ux - p.x * uz; i0 = Math.min(i0, u); i1 = Math.max(i1, u); j0 = Math.min(j0, v); j1 = Math.max(j1, v); }
    let l = i1 - i0, w = j1 - j0; const m = (i0 + i1) / 2, n = (j0 + j1) / 2;
    if (best && l * w >= best.area) continue;
    const cx = m * ux - n * uz, cz = m * uz + n * ux;
    if (w > l) { [l, w] = [w, l]; [ux, uz] = [-uz, ux]; }
    best = { cx, cz, ux, uz, l, w, area: l * w };
  }
  return best ? { ...best, fill: Math.abs(area) / best.area } : { area: Infinity, fill: 0 };
}

function bounded(shape) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of shape.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  return { ...shape, x0, x1, z0, z1, hit: (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && inside(shape.pts, x, z) && !shape.holes?.some((h) => inside(h, x, z)) };
}

/** Forest outlines have thousands of corners, so look each 6 m square up only once. */
function remembered(shape) {
  const known = new Map(), { hit } = shape;
  return { ...shape, hit: (x, z) => {
    if (x < shape.x0 || x > shape.x1 || z < shape.z0 || z > shape.z1) return false;
    const i = Math.floor(x / 6), j = Math.floor(z / 6), key = i * 1000003 + j;
    if (!known.has(key)) known.set(key, hit(i * 6 + 3, j * 6 + 3));
    return known.get(key);
  } };
}

/** Finds whether a point is on or beside any path or road. */
class Tracks {
  constructor() { this.cells = new Map(); }

  add(pts, half) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 20));
      for (let k = 0; k < n; k++) {
        const s = [a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, a.x + ((b.x - a.x) * (k + 1)) / n, a.z + ((b.z - a.z) * (k + 1)) / n, half];
        const q = `${Math.floor((s[0] + s[2]) / 80)},${Math.floor((s[1] + s[3]) / 80)}`;
        if (!this.cells.has(q)) this.cells.set(q, []);
        this.cells.get(q).push(s);
      }
    }
  }

  blocked(x, z, margin) {
    const i = Math.floor(x / 40), j = Math.floor(z / 40);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const [x0, z0, x1, z1, half] of this.cells.get(`${a},${b}`) ?? []) {
      const u = x1 - x0, v = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * u + (z - z0) * v) / (u * u + v * v || 1)));
      if (Math.hypot(x - x0 - u * t, z - z0 - v * t) < half + margin) return true;
    }
    return false;
  }
}

/** Ground height everywhere, blended from the route's own elevation profile. */
class Ground {
  constructor(route, terrain) {
    this.cells = new Map(); this.cache = new Map(); this.terrain = terrain;
    const heights = terrain ? seatRoute(route, terrain) : route.y;
    this.mean = heights.reduce((a, b) => a + b, 0) / route.n;
    for (let i = 0; i < route.n; i += 2) {
      const k = `${Math.floor(route.x[i] / HASH)},${Math.floor(route.z[i] / HASH)}`;
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k).push(route.x[i], heights[i], route.z[i]);
    }
  }

  near(x, z, radius, visit) {
    const r = Math.ceil(radius / HASH), cx = Math.floor(x / HASH), cz = Math.floor(z / HASH);
    for (let i = cx - r; i <= cx + r; i++) for (let j = cz - r; j <= cz + r; j++) {
      const c = this.cells.get(`${i},${j}`);
      if (c) for (let k = 0; k < c.length; k += 3) visit((c[k] - x) ** 2 + (c[k + 2] - z) ** 2, c[k + 1]);
    }
  }

  distanceToRoute(x, z, max = 50) {
    let best = max * max;
    this.near(x, z, max, (d2) => { if (d2 < best) best = d2; });
    return Math.sqrt(best);
  }

  lattice(i, j) {
    const key = `${i},${j}`;
    let v = this.cache.get(key);
    if (v !== undefined) return v;
    const x = i * CELL, z = j * CELL;
    let sum = this.mean * 1e-5, w = 1e-5, best = REACH * REACH;
    this.near(x, z, REACH, (d2, y) => {
      if (d2 < best) best = d2;
      const f = 1 - d2 / (REACH * REACH);
      if (f <= 0) return;
      const k = (f * f * f) / (d2 + 150);
      sum += y * k; w += k;
    });
    const real = this.terrain?.at(x, z);
    if (real) { // the road's own height beside the road, easing into the real land
      const t = Math.min(1, Math.max(0, (Math.sqrt(best) - 9) / 26)), k = t * t * (3 - 2 * t);
      v = (sum / w) * (1 - k) + real.land * k;
      if (best > 100) for (const q of this.water ?? []) if (q.hit(x, z)) { v = Math.min(v, q.level - 1.2); break; } // elevation data shows a pond's surface, so dig its bed
      this.cache.set(key, v);
      return v;
    }
    // Gentle invented relief, only away from the route where the real height is unknown.
    const away = Math.min(1, Math.max(0, (Math.sqrt(best) - 30) / 200));
    v = sum / w + away * 7 * (Math.sin(x / 97 + z / 180) + Math.sin(z / 71 - x / 230));
    // Lake beds sit below the water surface, except where the route crosses.
    if (best > 400) for (const w of this.water ?? []) if (w.hit(x, z)) { v = w.level - 1.5; break; }
    this.cache.set(key, v);
    return v;
  }

  slope(i, j) {
    const n = new THREE.Vector3(this.lattice(i - 1, j) - this.lattice(i + 1, j), 2 * CELL, this.lattice(i, j - 1) - this.lattice(i, j + 1));
    return n.normalize();
  }

  // Matches the terrain triangles exactly, so roads never sink into the mesh.
  height(x, z) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), u = x / CELL - i, v = z / CELL - j;
    const b = this.lattice(i + 1, j), c = this.lattice(i, j + 1);
    if (u + v <= 1) { const a = this.lattice(i, j); return a + (b - a) * u + (c - a) * v; }
    const d = this.lattice(i + 1, j + 1);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
}

/** Multiply in the same texture at a much larger scale, which hides the repeating tiles. */
function untile(material, boost) {
  material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `diffuseColor.rgb *= texture2D(map, vMapUv).rgb * texture2D(map, vMapUv * 0.137 + 0.31).rgb * ${boost.toFixed(2)};`);
  };
  return material;
}

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.ratio = Math.min(devicePixelRatio, 2); this.renderer.setPixelRatio(this.ratio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(HAZE, 120, VIEW - 40);
    this.sky = makeSky(SUN, HAZE); this.scene.add(this.sky);
    const sun = this.sun = new THREE.DirectionalLight(0xffecd0, 3.6); sun.position.copy(SUN);
    sun.sky = new THREE.HemisphereLight(0xc6dcf5, 0x6b6a4c, 1.7);
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.3, VIEW + 400);
    const tex = this.tex = makeTextures();
    this.plants = makePlants(this.renderer, tex, sun);
    this.scene.add(sun, sun.target, sun.sky);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.06; sun.shadow.bias = -0.0006;
    Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 260 });
    this.matGround = untile(new THREE.MeshLambertMaterial({ map: tex.grass, vertexColors: true }), 1.9);
    this.matWalls = [tex.siding, tex.brick].map((map) => new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide }));
    this.matRoof = new THREE.MeshLambertMaterial({ map: tex.shingle, vertexColors: true, side: THREE.DoubleSide });
    this.matWater = makeWater(SUN, HAZE);
    const lay = (color, k, map, boost) => {
      const m = new THREE.MeshLambertMaterial({ color, map: map ?? null, polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 2 });
      return map ? untile(m, boost) : m;
    };
    this.matShoulder = lay(0xb5a88f, 1, tex.gravel, 5); this.matRoad = lay(0xc4c3bd, 2, tex.asphalt, 15); this.matPath = lay(0xb4b4b2, 3, tex.asphalt, 15);
    this.matLine = lay(0xe9e6da, 4); this.matYellow = lay(0xd9a935, 4);
    this.matArea = { course: lay(0x8b9a5e, 1, tex.grass, 1.9), fairway: lay(0x6d9450, 2, tex.grass, 2), tee: lay(0x5f8a48, 3, tex.grass, 2.1), green: lay(0x74a75c, 3, tex.grass, 2.2), bunker: lay(0xe2d3a8, 4),
      park: lay(0x93a660, 1, tex.grass, 1.9), pitch: lay(0x7c9a55, 2, tex.grass, 2), playground: lay(0xb79a72, 2, tex.gravel, 5), track: lay(0xb9614a, 2), beach: lay(0xe0d0a6, 2, tex.gravel, 5), parking: lay(0xa9a9a6, 2, tex.asphalt, 15) };
    this.matSolid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }); this.matWalk = lay(0xb9b4a8, 1);
    const [tuft, tuftMat] = tuftModel(tex);
    this.tufts = new THREE.InstancedMesh(tuft, tuftMat, 5200); this.tufts.frustumCulled = false; this.tufts.receiveShadow = true;
    this.scene.add(this.tufts);
    this.selves = [];
    this.people = new People(this.scene); this.company = true;
    this.stride = 0; this.motion = true;
    this.fixedQuality = new URLSearchParams(location.search).has('full'); // ?full never lowers the detail
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  load(route, unit, terrain = null) {
    this.clear();
    this.traffic = new Traffic(route.length, Date.now());
    this.route = route; this.ground = new Ground(route, terrain); this.terrain = terrain;
    this.chunks = new Map(); this.look = null; this.tuftAt = null;
    this.group = new THREE.Group(); this.scene.add(this.group);
    const line = Array.from({ length: route.n }, (_, i) => ({ x: route.x[i], z: route.z[i] }));
    this.tracks = new Tracks(); this.tracks.add(line, 3.2);
    // Where the course doubles back, the road is already there.
    const parts = []; let part = [];
    line.forEach((p, i) => {
      if (!route.repeat[i] || !route.repeat[Math.max(0, i - 3)] || !route.repeat[Math.min(route.n - 1, i + 3)]) part.push(p);
      else if (part.length) { parts.push(part); part = []; }
    });
    parts.push(part);
    const lines = parts.filter((p) => p.length > 1);
    this.addRibbon(lines.map((pts) => ({ pts, width: 6.6 })), this.matShoulder, 0.07);
    this.addRibbon(lines.map((pts) => ({ pts, width: 5.6 })), this.matPath, 0.14);
    this.addRibbon(lines.flatMap((pts) => [-2.6, 2.6].map((shift) => ({ pts, width: 0.1, shift }))), this.matLine, 0.17);
    this.addDashes();
    this.addMarkers(unit);
    this.areas = []; this.lighthouses = [];
    if (route.project) for (const l of LIGHTHOUSES) this.addLighthouse({ ...route.project(l), height: l.height, style: l.style });
  }

  clear() {
    if (!this.group) return;
    for (const g of this.chunks.values()) this.drop(g);
    this.group.traverse((o) => { o.geometry?.dispose(); if (o.userData.own) { o.material.map?.dispose(); o.material.dispose(); } });
    this.scene.remove(this.group);
    this.group = null; this.map = null; this.tufts.count = 0;
  }

  drop(chunk) {
    this.scene.remove(chunk);
    chunk.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (!o.userData.shared) o.geometry?.dispose(); });
  }

  /** Real buildings, roads, water and woods; replaces invented surroundings. */
  setMap(map) {
    this.map = { buildings: map.buildings.map(bounded), water: map.water.map(bounded), woods: map.woods.map((w) => remembered(bounded(w))) };
    // GPS drift can put the route through a wall, so leave those buildings out.
    this.map.buildings = this.map.buildings.filter((b) => {
      const r = this.route;
      for (let i = 0; i < r.n; i++) if (b.hit(r.x[i], r.z[i])) return false;
      return b.pts.every((p) => this.ground.distanceToRoute(p.x, p.z, 10) > 4);
    });
    // The big lake or river already comes with the terrain, at its true level.
    if (this.terrain?.hasWater) this.map.water = this.map.water.filter((w) => Math.max(w.x1 - w.x0, w.z1 - w.z0) < 2500 && w.pts.filter((p) => { const q = this.terrain.at(p.x, p.z); return q && q.shore === q.shore; }).length < w.pts.length / 2);
    // Low on the bank rather than at its very lowest point, which may be the ditch it drains to.
    for (const w of this.map.water) { const h = w.pts.map((p) => this.ground.height(p.x, p.z)).sort((a, b) => a - b); w.level = h[Math.floor(h.length * 0.2)] - 0.25; }
    this.ground.water = this.map.water; this.ground.cache.clear(); this.tuftAt = null;
    for (const w of this.map.water) this.addWater(w);
    this.areas = map.areas.map((s) => bounded({ ...s, holes: null })); // nothing grows inside a running track either
    for (const s of map.areas) this.addArea(s);
    for (const l of map.lighthouses) this.addLighthouse(l);
    // The tower stands in for its own footprint.
    this.map.buildings = this.map.buildings.filter((b) => !this.lighthouses.some((l) => b.hit(l.x, l.z) && bestBox(b.pts).area < 160));
    for (const r of map.roads) this.tracks.add(r.pts, r.width / 2);
    this.addRibbon(map.roads, this.matRoad, 0.1);
    // A path under the course itself would only flicker through it.
    const walks = map.paths.flatMap(({ pts, width }) => {
      const runs = [[]];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[i + 1], n = b ? Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 5)) : 1;
        for (let k = 0; k < n; k++) { const q = b ? { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n } : a; if (this.ground.distanceToRoute(q.x, q.z, 10) > 4.2) runs[runs.length - 1].push(q); else runs.push([]); }
      }
      return runs.filter((p) => p.length > 1).map((p) => ({ pts: p, width }));
    });
    for (const w of walks) this.tracks.add(w.pts, w.width / 2);
    this.addRibbon(walks, this.matWalk, 0.06);
    this.map.trees = map.trees;
    const surface = (x, z) => { const q = this.terrain?.at(x, z); if (q && q.shore === q.shore) return q.shore; return this.map.water.find((w) => w.hit(x, z))?.level ?? NaN; };
    const shore = buildShore(map, { height: (x, z) => this.ground.height(x, z), surface, clear: (x, z) => this.ground.distanceToRoute(x, z, 10) > 3.9, material: this.matSolid });
    if (shore) this.group.add(shore);
    for (const g of this.chunks.values()) this.drop(g);
    this.chunks.clear();
  }

  addLighthouse({ x, z, height, style }) {
    if (this.ground.distanceToRoute(x, z, 1500) >= 1500) return;
    // Map data gives a more exact spot for one that is already standing.
    let spot = this.lighthouses.find((l) => Math.hypot(l.x - x, l.z - z) < 200);
    if (!spot) this.lighthouses.push(spot = { tower: style === 'octagon' ? makeFondDuLac() : makeLighthouse(height) });
    spot.x = x; spot.z = z;
    spot.tower.position.set(x, this.ground.height(x, z), z); this.group.add(spot.tower);
    this.tracks.add([{ x, z }, { x: x + 0.1, z }], 7); // keeps plants off its base
  }

  /** Mown grass, sand and tarmac, cut to shape and draped over the land. */
  addArea({ kind, pts, holes = [] }) {
    if (kind === 'football') { this.addFootball(pts); return; }
    const lift = { course: 0.02, fairway: 0.04, tee: 0.06, green: 0.06, bunker: 0.08, park: 0.01, pitch: 0.03, playground: 0.04, track: 0.05, beach: 0.04, parking: 0.05 }[kind], g = this.ground, pos = [], uv = [];
    const drape = (a, b, c, seen = false) => {
      const d = [[a, b, c], [b, c, a], [c, a, b]].map((t) => [Math.hypot(t[0].x - t[1].x, t[0].z - t[1].z), t]).sort((p, q) => q[0] - p[0])[0];
      if (d[0] < 90 && !seen) { seen = true; if (g.distanceToRoute((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3, 400) >= 400) return; } // big parks reach far out of sight
      if (d[0] > 6) { const [p, q, r] = d[1], m = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }; drape(p, m, r, seen); drape(m, q, r, seen); return; }
      for (const p of (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) > 0 ? [a, c, b] : [a, b, c]) { pos.push(p.x, g.height(p.x, p.z) + lift, p.z); uv.push(p.x / 2.4, p.z / 2.4); }
    };
    const flat = (l) => l.map((p) => new THREE.Vector2(p.x, p.z)), all = [pts, ...holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(flat(pts), holes.map(flat))) drape(...t.map((i) => all[i]));
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geo, this.matArea[kind]); mesh.receiveShadow = true; this.group.add(mesh);
    if (kind === 'track') this.addLanes(pts, holes[0]);
    if (kind !== 'green') return;
    const x = pts.reduce((a, p) => a + p.x, 0) / pts.length, z = pts.reduce((a, p) => a + p.z, 0) / pts.length, y = g.height(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6), this.matLine); pole.position.set(x, y + 1.2, z);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.45), this.matFlag ??= new THREE.MeshLambertMaterial({ color: 0xc8322b, side: THREE.DoubleSide })); flag.position.set(x + 0.38, y + 2.15, z);
    pole.castShadow = flag.castShadow = true; this.group.add(pole, flag);
  }

  /** White lines around a running track, spaced like real lanes. */
  addLanes(pts, hole) {
    const turn = Math.sign(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p.x * q.z - q.x * p.z; }, 0));
    const reach = Math.min(...hole.map((h) => Math.min(...pts.map((p, i) => { const q = pts[(i + 1) % pts.length], l = (q.x - p.x) ** 2 + (q.z - p.z) ** 2 || 1, t = Math.min(1, Math.max(0, ((h.x - p.x) * (q.x - p.x) + (h.z - p.z) * (q.z - p.z)) / l)); return Math.hypot(h.x - p.x - t * (q.x - p.x), h.z - p.z - t * (q.z - p.z)); }))));
    const lanes = []; for (let o = 0.1; o < Math.min(reach, 12); o += 1.22) lanes.push({ pts: [...pts, pts[0]], width: 0.07, shift: o * turn });
    this.addRibbon(lanes, this.matLine, 0.09);
  }

  /** A marked football field, 120 by 53 1/3 yards, squared up on its mapped outline. */
  addFootball(pts) {
    const box = bestBox(pts), g = this.ground, L = 109.73, W = 48.77, f = { x: box.cx, z: box.cz, ux: box.ux, uz: box.uz }, pos = [], uv = [], idx = [], nu = 64, nv = 28;
    if (g.distanceToRoute(f.x, f.z, 500) >= 500) return;
    const at = (a, b) => [f.x + f.ux * a - f.uz * b, f.z + f.uz * a + f.ux * b];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [x, z] = at((i / nu - 0.5) * L, (j / nv - 0.5) * W); pos.push(x, g.height(x, z) + 0.07, z); uv.push(i / nu, j / nv); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = i * (nv + 1) + j; idx.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, this.matField ??= new THREE.MeshLambertMaterial({ map: footballTexture(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })); mesh.receiveShadow = true; this.group.add(mesh);
    const yellow = this.matPost ??= new THREE.MeshLambertMaterial({ color: 0xf0c52e });
    for (const s of [-1, 1]) { // posts stand on the end lines: 10 ft bar, 23 ft 4 in between uprights
      const [x, z] = at((s * L) / 2, 0), post = new THREE.Group(), add = (r, h, px, py, pz, flat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), yellow); m.position.set(px, py, pz); if (flat) m.rotation.x = Math.PI / 2; m.castShadow = true; post.add(m); };
      add(0.09, 3.05, 0, 1.52, 0); add(0.07, 7.11, 0, 3.05, 0, true); add(0.05, 6.1, 0, 6.1, 3.55); add(0.05, 6.1, 0, 6.1, -3.55);
      post.position.set(x, g.height(x, z), z); post.rotation.y = Math.atan2(-f.uz, f.ux); this.group.add(post);
    }
  }

  addWater({ pts, level, holes = [] }) {
    const flat = pts.map((p) => new THREE.Vector2(p.x, p.z)), pos = [];
    const inner = holes.map((h) => h.map((p) => new THREE.Vector2(p.x, p.z))), all = [flat, ...inner].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(flat, inner)) for (const i of t) pos.push(all[i].x, level, all[i].y);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    this.group.add(new THREE.Mesh(geo, this.matWater));
  }

  addRibbon(lines, material, lift) {
    const pos = [], uv = [], idx = [], g = this.ground;
    for (const { pts, width, shift = 0 } of lines) {
      const rows = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2.5));
        for (let k = 0; k < n; k++) rows.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
      }
      rows.push(pts[pts.length - 1]);
      const across = Math.max(2, Math.round(width / 2.5));
      rows.forEach((p, i) => {
        const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)];
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
        const base = pos.length / 3;
        for (let k = 0; k <= across; k++) {
          const o = shift + (k / across - 0.5) * width, x = p.x + nx * o, z = p.z + nz * o;
          pos.push(x, g.height(x, z) + lift, z); uv.push(x / 3.5, z / 3.5);
          if (i < rows.length - 1 && k < across) {
            const q = base + k, r = q + across + 1;
            idx.push(q, q + 1, r, q + 1, r + 1, r);
          }
        }
      });
    }
    if (!idx.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // Straight-up normals keep the surface evenly lit whichever way it winds.
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, material); mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  addDashes() {
    const r = this.route, lines = [];
    for (let d = 4; d < r.length - 4; d += 12) if (!r.repeat[Math.round(d / r.step)]) lines.push({ pts: [r.at(d), r.at(d + 1.5), r.at(d + 3)], width: 0.12 });
    this.addRibbon(lines, this.matYellow, 0.17);
  }

  addMarkers(unit) {
    const r = this.route;
    const sign = (d, text, color) => {
      const p = r.at(d), q = r.at(d - 3), a = Math.atan2(p.x - q.x, p.z - q.z);
      const c = document.createElement('canvas'); c.width = 256; c.height = 160;
      const g = c.getContext('2d');
      g.fillStyle = color; g.fillRect(0, 0, 256, 160);
      g.fillStyle = '#fff'; g.font = '700 104px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 128, 86, 236);
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.06), new THREE.MeshBasicMaterial({ map }));
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 0.1), new THREE.MeshLambertMaterial({ color: 0x4b5052 }));
      board.userData.own = post.userData.own = true;
      // Right-hand edge of the path, facing the oncoming runner.
      const x = p.x - Math.cos(a) * 4.1, z = p.z + Math.sin(a) * 4.1, y = this.ground.height(x, z);
      board.position.set(x, y + 2.3, z); board.rotation.y = a + Math.PI;
      post.position.set(x + Math.sin(a) * 0.08, y + 1.1, z + Math.cos(a) * 0.08);
      post.castShadow = board.castShadow = true;
      this.group.add(board, post);
    };
    for (let i = 1; i * unit.metres < r.length - 60; i++) sign(i * unit.metres, `${unit.label.toUpperCase()} ${i}`, '#24566b');
    sign(r.length - 0.5, 'FINISH', '#b8452a');
  }

  buildChunk(ci, cj) {
    const g = this.ground, group = new THREE.Group(), x0 = ci * SIZE, z0 = cj * SIZE, n = CHUNK + 1;
    const overlaps = (s) => s.x1 >= x0 && s.x0 <= x0 + SIZE && s.z1 >= z0 && s.z0 <= z0 + SIZE;
    // Every lattice point's real water level, so land and lake meet along the true shoreline.
    const levels = [], wetAt = (x, z) => { const q = this.terrain?.at(x, z); return !!q && q.shore === q.shore && g.height(x, z) < q.shore + 0.35; };
    let lake = NaN;
    if (this.terrain?.hasWater) for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) { const q = this.terrain.at(x0 + i * CELL, z0 + j * CELL); if (q && q.shore === q.shore) levels.push(q.shore); }
    if (levels.length) { levels.sort((a, b) => a - b); lake = levels[levels.length >> 1]; }
    const water = this.map?.water.filter(overlaps) ?? [], woods = this.map?.woods.filter(overlaps) ?? [];
    const buildings = this.map?.buildings.filter(overlaps) ?? [], areas = this.areas.filter(overlaps);
    const pos = [], nor = [], uv = [], col = [], idx = [], c = new THREE.Color();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL, wi = ci * CHUNK + i, wj = cj * CHUNK + j;
      const patch = Math.sin(x / 61 + 1) * Math.sin(z / 83) + Math.sin(x / 23 + z / 31) * 0.5, dry = 0.5 + patch * 0.28 + hash(wi, wj) * 0.2;
      c.setRGB(0.3 + dry * 0.2, 0.42 + dry * 0.1, 0.17 + dry * 0.07);
      if (woods.some((w) => w.hit(x, z))) c.multiplyScalar(0.6);
      const m = g.slope(wi, wj), above = g.lattice(wi, wj) - lake;
      if (above < 0.7) c.lerp(SAND, Math.min(1, (0.7 - above) / 0.5));
      pos.push(x, g.lattice(wi, wj), z); nor.push(m.x, m.y, m.z); uv.push(x / 3.2, z / 3.2); col.push(c.r, c.g, c.b);
      if (i < CHUNK && j < CHUNK) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const land = new THREE.Mesh(geo, this.matGround); land.receiveShadow = true; group.add(land);
    if (lake === lake) { // only around the water itself, so a pond never floods the block
      const flat = [], wet = (i, j) => { const q = this.terrain.at(x0 + i * CELL, z0 + j * CELL); return q && q.shore === q.shore ? q.shore : NaN; };
      const at = Array.from({ length: (n + 2) ** 2 }, (_, k) => wet((k % (n + 2)) - 1, Math.floor(k / (n + 2)) - 1));
      for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
        let y = NaN;
        for (let b = 0; b < 4 && y !== y; b++) for (let a = 0; a < 4; a++) { const v = at[(j + b) * (n + 2) + i + a]; if (v === v) { y = v; break; } }
        if (y !== y) continue;
        const l = x0 + i * CELL, t = z0 + j * CELL; flat.push(l, y, t, l, y, t + CELL, l + CELL, y, t, l + CELL, y, t, l, y, t + CELL, l + CELL, y, t + CELL);
      }
      const surface = new THREE.BufferGeometry(); surface.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
      group.add(new THREE.Mesh(surface, this.matWater));
    }

    const spots = this.plants.map(() => []);
    for (let k = 0; k < 260; k++) {
      const x = x0 + hash(ci, cj, k * 3 + 1) * SIZE, z = z0 + hash(ci, cj, k * 3 + 2) * SIZE, roll = hash(ci, cj, k * 3 + 3);
      const grove = Math.sin(x / 70 + 2) + Math.sin(z / 55) + Math.sin((x + z) / 120);
      const wooded = this.map ? woods.some((w) => w.hit(x, z)) : grove > 0.7;
      if (roll > (wooded ? 0.8 : this.map ? 0.1 : 0.15)) continue;
      if (this.tracks.blocked(x, z, 3.4) || (lake === lake && (wetAt(x, z) || g.height(x, z) < lake + 0.7 && g.height(x, z) > lake - 3))) continue;
      if (areas.some((s) => !LOW.has(s.kind) && s.hit(x, z))) continue;
      if (water.some((w) => w.hit(x, z)) || buildings.some((b) => b.hit(x, z))) continue;
      const pick = hash(ci * 31 + k, cj, 11), pines = hash(Math.floor(x / 90), Math.floor(z / 90), 5) > 0.6;
      const kind = pick > 0.82 ? 4 : pines && pick < 0.6 ? 3 : pick < 0.3 ? 0 : pick < 0.56 ? 1 : 2;
      spots[kind].push(x, z, 0.75 + hash(k, ci, cj) * 0.55);
    }
    for (const t of this.map?.trees ?? []) {
      if (Math.floor(t.x / SIZE) !== ci || Math.floor(t.z / SIZE) !== cj || this.tracks.blocked(t.x, t.z, 0.3) || buildings.some((b) => b.hit(t.x, t.z))) continue;
      const v = hash(Math.round(t.x * 10), Math.round(t.z * 10), 9); spots[t.needles ? 3 : Math.floor(v * 3)].push(t.x, t.z, 0.6 + v * 0.35);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
    spots.forEach((s, kind) => {
      if (!s.length) return;
      const make = ([geometry, material], near) => {
        const mesh = new THREE.InstancedMesh(geometry, material, s.length / 3);
        mesh.userData.near = near; mesh.castShadow = near; mesh.receiveShadow = near;
        return mesh;
      };
      const set = [...this.plants[kind].near.map((x) => make(x, true)), ...this.plants[kind].far.map((x) => make(x, false))];
      for (let i = 0; i < s.length; i += 3) {
        q.setFromAxisAngle(up, s[i] * 7);
        m.compose(P.set(s[i], g.height(s[i], s[i + 1]) - 0.1, s[i + 1]), q, S.setScalar(s[i + 2]));
        for (const mesh of set) mesh.setMatrixAt(i / 3, m);
      }
      group.add(...set);
    });

    // Each building belongs to the one chunk holding its first corner.
    const mine = buildings.filter((b) => Math.floor(b.pts[0].x / SIZE) === ci && Math.floor(b.pts[0].z / SIZE) === cj);
    if (mine.length) group.add(...this.buildingMeshes(mine));
    this.scene.add(group);
    return group;
  }

  buildingMeshes(list) {
    const sets = [this.matWalls[0], this.matWalls[1], this.matRoof].map((material) => ({ material, pos: [], uv: [], col: [] }));
    const siding = [0xe9e5da, 0xc9d0d2, 0xd8cba9, 0x9fb0b4, 0xb7b39f, 0xf1efe9], brick = [0x9a5c47, 0xa87a5c, 0x8a5548, 0xb79a7c];
    const roofs = [0x6a6865, 0x575a5e, 0x75665a], c = new THREE.Color();
    const put = (set, p, uv) => { set.pos.push(...p); set.uv.push(...uv); set.col.push(c.r, c.g, c.b); };
    const quad = (set, a, b, d, e, uv) => [[a, 0], [b, 1], [d, 2], [a, 0], [d, 2], [e, 3]].forEach(([p, i]) => put(set, p, uv[i]));
    for (const b of list) {
      const pick = hash(b.pts[0].x, b.pts[0].z), box = bestBox(b.pts), low = b.height < 9 && box.area < 800, house = low && box.area < 420 && box.fill > 0.68;
      const set = sets[low && pick < 0.8 ? 0 : 1], tones = set === sets[0] ? siding : brick;
      const hs = b.pts.map((p) => this.ground.height(p.x, p.z)), lo = Math.min(...hs) - 0.5, base = Math.max(...hs) + 0.15;
      const wall = house ? Math.max(2.8, b.height * 0.8) : b.height, top = base + wall, floors = Math.max(1, Math.round(wall / 3.1));
      c.set(tones[Math.floor(pick * 97) % tones.length]);
      b.pts.forEach((p, i) => {
        const p2 = b.pts[(i + 1) % b.pts.length], len = Math.hypot(p2.x - p.x, p2.z - p.z), bays = Math.round(len / 3.6);
        // Walls too short for a window show the plain strip at the tile's edge.
        const u0 = bays ? 0 : 0.02, u1 = bays || 0.14;
        quad(set, [p.x, base, p.z], [p2.x, base, p2.z], [p2.x, top, p2.z], [p.x, top, p.z], [[u0, 0], [u1, 0], [u1, floors], [u0, floors]]);
        const keep = c.clone(); c.set(0x8d8a84); // foundation down to the lowest corner
        quad(set, [p.x, lo, p.z], [p2.x, lo, p2.z], [p2.x, base, p2.z], [p.x, base, p.z], [[0.01, 0], [0.12, 0], [0.12, 0.1], [0.01, 0.1]]);
        c.copy(keep);
      });
      const wallTone = c.clone(), roof = sets[2]; c.set(roofs[Math.floor(pick * 53) % roofs.length]);
      if (house) {
        // Gable roof along the longer side, with eaves.
        const { cx, cz, ux, uz, l, w } = box, L = l / 2 + 0.35, W = w / 2 + 0.45, rise = Math.min(4, w * 0.3), y = top - 0.1, ridge = y + rise;
        const at = (i, j, h) => [cx + ux * i - uz * j, h, cz + uz * i + ux * j], run = Math.hypot(W, rise) / 2.2, wide = L / 1.1;
        for (const side of [-1, 1]) quad(roof, at(-L, W * side, y), at(L, W * side, y), at(L, 0, ridge), at(-L, 0, ridge), [[0, 0], [wide, 0], [wide, run], [0, run]]);
        c.copy(wallTone);
        for (const end of [-1, 1]) [[-w / 2, y], [w / 2, y], [0, y + rise * 0.96]].forEach(([j, h]) => put(set, at((end * l) / 2, j, h), [0.02 + (j + w / 2) * 0.012, (h - y) / 3.1]));
      } else {
        const flat = b.pts.map((p) => new THREE.Vector2(p.x, p.z));
        for (const t of THREE.ShapeUtils.triangulateShape(flat, [])) for (const i of t) put(roof, [flat[i].x, top, flat[i].y], [flat[i].x / 2.2, flat[i].y / 2.2]);
      }
    }
    return sets.filter((s) => s.pos.length).map((s) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, s.material); mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    });
  }

  /** Grass blades around the runner, moved along in steps. */
  growTufts(x, z) {
    if (this.tuftAt && Math.hypot(x - this.tuftAt[0], z - this.tuftAt[1]) < 4) return;
    this.tuftAt = [x, z];
    const S = 0.75, R = 27, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    const water = this.map?.water ?? [], buildings = this.map?.buildings ?? [], close = (s) => s.x1 > x - R && s.x0 < x + R && s.z1 > z - R && s.z0 < z + R;
    const mown = this.areas.filter(close), solid = [...water, ...buildings, ...mown.filter((s) => !LOW.has(s.kind))].filter(close), P = new THREE.Vector3(), size = new THREE.Vector3();
    let n = 0;
    for (let i = Math.floor((x - R) / S); i <= (x + R) / S; i++) for (let j = Math.floor((z - R) / S); j <= (z + R) / S; j++) {
      const px = (i + hash(i, j, 21)) * S, pz = (j + hash(i, j, 22)) * S, d = Math.hypot(px - x, pz - z), roll = hash(i, j, 23);
      if (n >= 5200 || d > R || roll < d / R - 0.25 || this.tracks.blocked(px, pz, 0.35) || solid.some((s) => s.hit(px, pz))) continue;
      if (this.terrain?.hasWater) { const w = this.terrain.at(px, pz); if (w && w.shore === w.shore && this.ground.height(px, pz) < w.shore + 0.7) continue; }
      q.setFromAxisAngle(up, roll * 40);
      const k = (0.4 + hash(i, j, 24) * 0.6) * Math.min(1, (R - d) / 6) * (mown.some((s) => s.hit(px, pz)) ? 0.45 : 1);
      this.tufts.setMatrixAt(n, m.compose(P.set(px, this.ground.height(px, pz), pz), q, size.setScalar(k)));
      const v = 0.8 + hash(i, j, 25) * 0.35; this.tufts.setColorAt(n++, c.setRGB(0.36 * v, 0.44 * v, 0.2 * v));
    }
    this.tufts.count = n; this.tufts.instanceMatrix.needsUpdate = true; if (this.tufts.instanceColor) this.tufts.instanceColor.needsUpdate = true;
  }

  /** Give up sharpness, then shadows, if this device cannot keep up. */
  pace(dt) {
    if (dt <= 0 || dt > 0.5 || this.fixedQuality) return;
    this.slow = (this.slow ?? 0) * 0.98 + dt * 0.02; this.frames = (this.frames ?? 0) + 1;
    if (this.frames < 150 || this.slow < 1 / 34) return;
    this.frames = 0; this.slow = 0;
    if (this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.35); this.renderer.setPixelRatio(this.ratio); } else if (this.sun.castShadow) this.sun.castShadow = false; else this.fewer = true;
  }

  /** Add missing chunks nearest-first, within a time budget so frames stay smooth. */
  stream(x, z, budgetMs) {
    const r = Math.ceil(VIEW / SIZE), cx = Math.floor(x / SIZE), cz = Math.floor(z / SIZE), todo = [];
    const gap = (i, j) => Math.hypot((i + 0.5) * SIZE - x, (j + 0.5) * SIZE - z);
    for (let i = cx - r; i <= cx + r; i++) for (let j = cz - r; j <= cz + r; j++) {
      if (gap(i, j) < VIEW && !this.chunks.has(`${i},${j}`)) todo.push([gap(i, j), i, j]);
    }
    todo.sort((a, b) => a[0] - b[0]);
    const t0 = performance.now();
    for (const [, i, j] of todo) {
      this.chunks.set(`${i},${j}`, this.buildChunk(i, j));
      if (performance.now() - t0 > budgetMs) break;
    }
    for (const [k, g] of this.chunks) {
      const [i, j] = k.split(',').map(Number);
      const dx = Math.max(0, Math.abs((i + 0.5) * SIZE - x) - SIZE / 2), dz = Math.max(0, Math.abs((j + 0.5) * SIZE - z) - SIZE / 2), near = Math.hypot(dx, dz) < NEAR;
      if (g.userData.near !== near) { g.userData.near = near; for (const o of g.children) if (o.isInstancedMesh) o.visible = o.userData.near === near; }
      if (gap(i, j) > VIEW + SIZE) { this.drop(g); this.chunks.delete(k); }
    }
  }

  /** One figure per recorded run: [{ year, color }]. The first is the run this course came from. */
  setSelves(list) {
    const key = JSON.stringify(list);
    if (key === this.selvesKey) return;
    this.selvesKey = key;
    for (const g of this.selves) { this.scene.remove(g); g.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); }
    this.selves = list.map(({ year, color }) => {
      const g = makeRunner(color);
      if (list.length > 1) { g.userData.tag = makeTag(year, color); g.add(g.userData.tag); }
      this.scene.add(g); return g;
    });
    this.traffic = new Traffic(this.route.length, Date.now(), list.length > 1 ? 1 : 0);
  }

  /** Put the recorded runners at these distances, spread over the left of the road; null hides them. */
  placeSelves(at, time) {
    this.selves.forEach((g, i) => { g.userData.row = i; g.visible = at !== null; if (at) this.placeSelf(g, at[i], time, this.selves.length > 1 ? 0.9 + (i % 3) * 0.55 : 1.1, Math.floor(i / 3) * 1.4); });
  }

  placeSelf(g, d, time, lane, ahead) {
    const done = d >= this.route.length; d += ahead;
    const r = this.route, k = Math.min(d, r.length - 1), p = r.at(k), q = r.at(k + 1), a = Math.atan2(q.x - p.x, q.z - p.z);
    const x = p.x + Math.cos(a) * lane, z = p.z - Math.sin(a) * lane, s = done ? 0 : time * 8.6 + lane * 4;
    g.position.set(x, this.ground.height(x, z) + 0.17 + Math.abs(Math.sin(s)) * 0.06, z);
    g.rotation.y = a;
    g.userData.pose(s);
    // Tags keep a readable size far off, and get out of the way close up.
    const { tag } = g.userData;
    if (tag) { const far = this.camera.position.distanceTo(g.position), k = Math.max(1, far / 11); tag.visible = far > 2.5; tag.scale.set(0.62 * k, 0.25 * k, 1); tag.position.y = 2 + (0.13 + (g.userData.row % 3) * 0.24) * k; }
  }

  /** Bird's-eye view of the course at distance d. A jump turns the camera at once. */
  hover(d, dt, jump = false) {
    if (!this.route) return;
    const r = this.route, mean = (from, to) => { // averaging rounds off corners at flying speed
      let x = 0, z = 0; for (let i = 0; i <= 12; i++) { const p = r.at(r.closed ? from + ((to - from) * i) / 12 : Math.max(0, Math.min(r.length, from + ((to - from) * i) / 12))); x += p.x / 13; z += p.z / 13; }
      return { x, z };
    };
    if (this.guide?.parent !== this.group) {
      const before = this.group.children.length, line = Array.from({ length: Math.ceil(r.n / 2) }, (_, i) => { const k = Math.min(r.n - 1, i * 2); return { x: r.x[k], z: r.z[k] }; });
      this.addRibbon([{ pts: line, width: 3 }], this.matGuide ??= new THREE.MeshBasicMaterial({ color: 0xff7a35, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }), 0.3);
      this.guide = this.group.children[before];
      this.pin = new THREE.Mesh(new THREE.ConeGeometry(3.2, 9, 20).rotateX(Math.PI), this.matPin ??= new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555555 }));
      this.group.add(this.pin);
    }
    this.flying(true);
    const mid = mean(d - 45, d + 45), back = mean(d - 130, d - 20), fore = mean(d + 20, d + 130), gap = Math.hypot(fore.x - back.x, fore.z - back.z);
    const heading = gap > 12 ? Math.atan2(fore.x - back.x, fore.z - back.z) : this.fly ?? 0; // hold steady through a turnaround
    if (jump || this.fly == null) this.fly = heading;
    this.fly += Math.atan2(Math.sin(heading - this.fly), Math.cos(heading - this.fly)) * (1 - Math.exp(-dt * 1.6));
    const fx = Math.sin(this.fly), fz = Math.cos(this.fly), y = this.ground.height(mid.x, mid.z), p = r.at(d);
    this.flyY = jump || this.flyY == null ? y : this.flyY + (y - this.flyY) * (1 - Math.exp(-dt * 2));
    this.stream(mid.x + fx * 170, mid.z + fz * 170, 10);
    this.pin.position.set(p.x, this.ground.height(p.x, p.z) + 6.5, p.z);
    const ex = mid.x - fx * 105, ez = mid.z - fz * 105;
    this.camera.position.set(ex, Math.max(this.flyY + 72, this.ground.height(ex, ez) + 30), ez);
    this.camera.lookAt(mid.x + fx * 55, this.flyY, mid.z + fz * 55);
    if (this.motion) { this.sky.material.uniforms.time.value += dt; this.matWater.uniforms.time.value += dt; }
    this.renderer.render(this.scene, this.camera);
  }

  /** The course line and pin belong to the flyover; blades and close shadows to the run. */
  flying(on) {
    if (this.guide) this.guide.visible = this.pin.visible = on;
    this.tufts.visible = !on; if (on) this.people.all.visible = false; this.sun.shadow.intensity = on ? 0 : 1;
    if (!on) { this.fly = this.flyY = null; this.look = null; this.pitch = undefined; this.tuftAt = null; }
  }

  /** A spot on the course: distance along it, and metres left of the centre line. */
  spot(d, left) {
    const r = this.route, k = Math.max(0.5, Math.min(r.length - 0.5, d)), q = r.at(k + 0.5), p = r.at(k - 0.5), a = Math.atan2(q.x - p.x, q.z - p.z);
    const x = (p.x + q.x) / 2 + Math.cos(a) * left, z = (p.z + q.z) / 2 - Math.sin(a) * left;
    return { x, z, a, y: this.ground.height(x, z) + (Math.abs(left) < 2.8 ? 0.14 : Math.abs(left) < 3.3 ? 0.07 : 0) };
  }

  render(d, speed, cadence, dt, budgetMs = 6) {
    if (!this.route) return;
    this.people.all.visible = this.company;
    if (this.company) { this.traffic.step(Math.min(dt, 0.25), d, speed); this.people.draw(this.traffic.groups, (a, b) => this.spot(a, b), this.fewer); }
    const r = this.route, p = r.at(d);
    this.stream(p.x, p.z, budgetMs);
    // Look down the path, turning gradually so bends feel like bends and not snaps.
    const end = !r.closed && d + 16 > r.length;
    const a = end ? r.at(r.length - 16) : p, b = end ? r.at(r.length) : r.at(d + 16);
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    const ease = 1 - Math.exp(-dt * 2.5);
    this.look ??= heading;
    this.look += Math.atan2(Math.sin(heading - this.look), Math.cos(heading - this.look)) * ease;
    const spm = cadence || (speed > 0.3 ? 120 + Math.min(speed, 5) * 14 : 0);
    this.stride += (spm / 60) * dt * Math.PI;
    const bob = this.motion ? Math.min(1, speed / 3) * 0.035 : 0, sway = Math.sin(this.stride) * bob * 0.7;
    const y = this.ground.height(p.x, p.z);
    const fx = Math.sin(this.look), fz = Math.cos(this.look);
    this.camera.position.set(p.x - fz * sway, y + 1.8 + Math.abs(Math.sin(this.stride)) * bob, p.z + fx * sway);
    const ty = this.ground.height(p.x + fx * 30, p.z + fz * 30);
    const pitch = (ty - y) * 0.7;
    this.pitch = (this.pitch ?? pitch) + (pitch - (this.pitch ?? pitch)) * ease;
    this.camera.lookAt(p.x + fx * 30, y + 1.6 + this.pitch, p.z + fz * 30);
    this.growTufts(p.x, p.z); this.pace(dt);
    // The shadow area travels with the runner, in whole steps so edges do not shimmer.
    const sx = Math.round((p.x + fx * 32) / 4) * 4, sz = Math.round((p.z + fz * 32) / 4) * 4, sy = Math.round(y / 4) * 4;
    this.sun.target.position.set(sx, sy, sz); this.sun.position.set(sx, sy, sz).addScaledVector(SUN, 120);
    if (this.motion) { this.sky.material.uniforms.time.value += dt; this.matWater.uniforms.time.value += dt; }
    this.renderer.render(this.scene, this.camera);
  }
}
