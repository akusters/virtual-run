// First-person 3D world generated around a route.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LANDMARKS } from './landmarks.js';
import { OVERPASSES } from './sights.js';
import { BEACHES, BRIDGES, DOCKS, RIVERS, SIGNS } from './places.js';
import { footballTexture, makeLighthouse, makePlants, makeSky, makeTag, makeTextures, makeWater, tuftModel } from './look.js';
import { People } from './people.js';
import { RaceDay } from './raceday.js';
import { raceFacts, seasonOf, sunAt } from './races.js';
import { buildShore } from './shore.js';
import { inside } from './osm.js';
import { seatRoute } from './terrain.js';
import { Traffic } from './traffic.js';

const CELL = 10, CHUNK = 16, SIZE = CELL * CHUNK, VIEW = 720; // metres
const REACH = 250, HASH = 50;
const HAZE = 0xc3d3de, SUN = new THREE.Vector3(-0.62, 0.6, 0.42).normalize();
const SAND = new THREE.Color(0.62, 0.54, 0.4);
const SNOW = new THREE.Color(1.36, 1.24, 1.56), FALLEN = new THREE.Color(0.62, 0.36, 0.13);
const LOW = new Set(['course', 'park']); // grass that may still carry trees and short blades
/** The recorded runner: singlet, black shorts, backwards cap, shades, calf sleeves and a phone on the arm. */
const SELF = { kind: 'run', folk: 'self', age: 'adult', female: false, tall: 1, broad: 1, skin: 0xc08d6c, hair: 0x4a3526, style: 'short', bottom: 0x1d2026, shoes: 0xf3f4f5, sole: 0x7ccb3a, sock: 0x3fa7bd, sockTop: 0.89, hat: 0x1d2026, backwards: true, shades: true, sleeves: 'none', legs: 'shorts', calf: true, phone: true };
const GROUND = { summer: [0.3, 0.42, 0.17], spring: [0.3, 0.38, 0.17], autumn: [0.36, 0.38, 0.17], bare: [0.36, 0.33, 0.2], snow: [0.36, 0.33, 0.2] };
const BLADES = { summer: [0.36, 0.44, 0.2], spring: [0.37, 0.44, 0.2], autumn: [0.44, 0.42, 0.2], bare: [0.46, 0.4, 0.25], snow: [0.62, 0.58, 0.46] };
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
export class Ground {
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

  /** Metres along and off a bridge's centreline. */
  static onDeck(b, x, z) { const u = b.x1 - b.x0, v = b.z1 - b.z0, l = Math.hypot(u, v); return [((x - b.x0) * u + (z - b.z0) * v) / l, ((x - b.x0) * v - (z - b.z0) * u) / l, l]; }

  /** The land, kept below any bridge deck. */
  lattice(i, j) {
    let v = this.land(i, j); const x = i * CELL, z = j * CELL;
    for (const b of this.bridges ?? []) if (b.y0 !== undefined) { const [s, o, l] = Ground.onDeck(b, x, z), t = (s + b.over) / (l + 2 * b.over); if (t > -0.08 && t < 1.08 && Math.abs(o) < b.half + 6) v = Math.min(v, b.y0 + (b.y1 - b.y0) * t - 0.35); }
    return v;
  }

  land(i, j) {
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
    // Under a bridge the river runs on, however close the course is.
    for (const b of this.bridges ?? []) { const [s, o, l] = Ground.onDeck(b, x, z); if (s > -14 && s < l + 14 && Math.abs(o) < 24 && b.river.hit(x, z)) { v = b.river.level - 1.6; this.cache.set(key, v); return v; } }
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
    for (const b of this.bridges ?? []) if (b.y0 !== undefined) {
      const [s, o, l] = Ground.onDeck(b, x, z), t = (s + b.over) / (l + 2 * b.over);
      if (t > 0 && t < 1 && Math.abs(o) < b.half + 1) return b.y0 + (b.y1 - b.y0) * t + 1.1 * Math.sin(Math.PI * t) ** 2;
    }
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

/** A sailing yacht and a motor cruiser, bow towards +z, waterline at 0. */
function boatShapes() {
  const dye = (g, hex) => { const n = (g = g.index ? g.toNonIndexed() : g).attributes.position.count, c = new THREE.Color(hex); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); return g; };
  const hull = (L, B, H) => { const s = new THREE.Shape([[-B * 0.42, -L / 2], [B * 0.42, -L / 2], [B / 2, 0], [B * 0.36, L * 0.27], [0, L / 2], [-B * 0.36, L * 0.27], [-B / 2, 0]].map(([x, y]) => new THREE.Vector2(x, -y))); const g = new THREE.ExtrudeGeometry(s, { depth: H + 0.3, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.3, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { p.setX(i, p.getX(i) * 0.6); p.setZ(i, p.getZ(i) * 0.88); } g.computeVertexNormals(); return g; };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), pole = (r, h, x, y, z) => new THREE.CylinderGeometry(r, r, h, 5).translate(x, y, z);
  return [
    mergeGeometries([dye(hull(9.4, 3, 1.1), 0xf3f2ee), dye(box(1.7, 0.5, 3.6, 0, 1.3, 0.4), 0xe4e2da), dye(pole(0.07, 12.4, 0, 7.2, 0.9), 0xd8dadb), dye(new THREE.CylinderGeometry(0.16, 0.16, 3.9, 7).rotateX(Math.PI / 2).translate(0, 2.4, -1.1), 0x2b4f8c), dye(box(1.6, 0.05, 0.05, 0, 9, 0.9), 0xd8dadb), ...[[4.5, 1], [-4.6, 1]].map(([z, y]) => { const a = new THREE.Vector3(0, 13.3, 0.9), b = new THREE.Vector3(0, y, z), d = b.clone().sub(a); return dye(new THREE.CylinderGeometry(0.02, 0.02, d.length(), 3).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(...a.add(b).multiplyScalar(0.5)), 0x9a9da0); })]),
    mergeGeometries([dye(hull(9, 3.2, 1.4), 0xf6f5f1), dye(box(2.5, 0.8, 4.2, 0, 1.75, 0), 0xf1f0ea), dye(box(2.55, 0.35, 3.6, 0, 1.95, 0.1), 0x2a353c), dye(box(2.4, 0.12, 3, 0, 3.3, -0.5), 0x2f5fa0), ...[-1.1, 1.1].flatMap((x) => [-1.8, 0.8].map((z) => dye(pole(0.03, 1.3, x, 2.7, z), 0xc9ccce)))]),
  ];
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
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.3, 2200);
    const tex = this.tex = makeTextures();
    this.season = 'summer'; this.plants = makePlants(this.renderer, tex, sun);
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
    this.matArea = { course: lay(0x75864c, 1, tex.grass, 1.9), fairway: lay(0x6d9450, 2, tex.grass, 2), tee: lay(0x5f8a48, 3, tex.grass, 2.1), green: lay(0x74a75c, 3, tex.grass, 2.2), bunker: lay(0xe2d3a8, 4),
      park: lay(0x788b4c, 1, tex.grass, 1.9), pitch: lay(0x7c9a55, 2, tex.grass, 2), playground: lay(0xb79a72, 2, tex.gravel, 5), track: lay(0xb9614a, 2), beach: lay(new THREE.Color(1.6, 1.75, 1.9), 2, tex.gravel, 5), parking: lay(0xa9a9a6, 2, tex.asphalt, 15) };
    this.matSolid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }); this.matWalk = lay(0xb9b4a8, 1);
    const [tuft, tuftMat] = tuftModel(tex);
    this.tufts = new THREE.InstancedMesh(tuft, tuftMat, 5200); this.tufts.frustumCulled = false; this.tufts.receiveShadow = true;
    this.scene.add(this.tufts);
    this.selves = []; this.tags = new THREE.Group(); this.scene.add(this.tags);
    this.people = new People(this.scene); this.company = true; this.racing = true;
    this.stride = 0; this.motion = true; this.eye = new THREE.Vector3();
    this.fixedQuality = new URLSearchParams(location.search).has('full'); // ?full never lowers the detail
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  load(route, terrain = null) {
    this.clear();
    this.facts = route.date ? raceFacts(route.name) : null; this.dress(route);
    this.route = route; this.ground = new Ground(route, terrain); this.terrain = terrain;
    this.chunks = new Map(); this.look = null; this.tuftAt = null;
    this.group = new THREE.Group(); this.scene.add(this.group);
    const line = Array.from({ length: route.n }, (_, i) => ({ x: route.x[i], z: route.z[i] }));
    this.tracks = new Tracks(); this.tracks.add(line, 3.2);
    this.addRivers(route);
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
    this.addMarkers();
    this.areas = []; this.grounds = []; this.lighthouses = []; this.aside = 0; this.tilt = 0;
    this.sights = route.project ? [...LANDMARKS.filter((l) => !l.quiet).map((l) => ({ name: l.name.split(',')[0], within: l.within ?? Math.max(120, l.height * 7), pts: [route.project(l)] })), ...BRIDGES.map((b) => ({ name: b.name.split(',')[0], within: 70, pts: [route.project({ lat: (b.from.lat + b.to.lat) / 2, lon: (b.from.lon + b.to.lon) / 2 })] })), ...BEACHES.map((b) => ({ name: b.name.split(',')[0], within: 110, pts: b.pts.map(route.project) }))] : [];
    if (route.project) for (const l of LANDMARKS) this.addLighthouse({ ...route.project(l), height: l.height, make: l.make, keepOff: l.keepOff, base: l.base, lots: l.lots, open: l.open, reach: l.reach, covers: l.covers });
    if (route.project) this.addOverpasses(route);
    this.addPlaces(route);
    this.setRaceDay(this.racing);
  }

  /** Rivers built into the app, dug out before the road is laid, and the bridges over them. */
  addRivers(route) {
    this.rivers = []; const g = this.ground; if (!route.project) return;
    const beside = (pts) => pts.some((p) => g.distanceToRoute(p.x, p.z, 400) < 400);
    for (const { name, pts } of RIVERS) {
      const river = bounded({ name, pts: pts.map(route.project), holes: [] }); if (!beside(river.pts)) continue;
      const mouth = river.pts.map((p) => this.terrain?.at(p.x, p.z)?.shore).filter((v) => v === v && v !== undefined).sort((a, b) => a - b), bank = river.pts.map((p) => g.height(p.x, p.z)).sort((a, b) => a - b);
      river.level = mouth.length ? mouth[mouth.length >> 1] : bank[Math.floor(bank.length * 0.2)] - 1.4; this.rivers.push(river);
    }
    g.water = this.rivers; g.bridges = []; g.cache.clear();
    for (const b of BRIDGES) {
      const a = route.project(b.from), c = route.project(b.to), river = this.rivers.find((q) => q.hit((a.x + c.x) / 2, (a.z + c.z) / 2));
      if (!river || g.distanceToRoute((a.x + c.x) / 2, (a.z + c.z) / 2, 40) > 25) continue;
      const l = Math.hypot(c.x - a.x, c.z - a.z), over = 14, ux = (c.x - a.x) / l, uz = (c.z - a.z) / l, deck = { x0: a.x, z0: a.z, x1: c.x, z1: c.z, half: b.half, river, over, color: b.color };
      g.bridges.push(deck); g.cache.clear();
      const y0 = g.height(a.x - ux * (over + 8), a.z - uz * (over + 8)), y1 = g.height(c.x + ux * (over + 8), c.z + uz * (over + 8)); deck.y0 = y0; deck.y1 = y1;
      this.tracks.add([{ x: a.x - ux * over, z: a.z - uz * over }, { x: c.x + ux * over, z: c.z + uz * over }], b.half + 1); this.addBridge(deck, l, ux, uz);
    }
    for (const q of this.rivers) this.addWater(q);
  }

  /** `o` runs across the deck: negative on the seaward side of Racine's bridge. */
  addBridge(b, l, ux, uz) {
    const g = this.ground, L = (color) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }), paint = L(b.color), shade = L(new THREE.Color(b.color).multiplyScalar(0.72)), stone = L(0xd3cfc4), road = L(0x55575a), walk = L(0xc4c1b8), brown = L(0x4b3a33), slate = L(0x55524f), pane = L(0x38505a), black = L(0x23262a), white = L(0xf1efe6), level = b.river.level;
    const at = (s, o, y = 0) => { const x = b.x0 + ux * s + uz * o, z = b.z0 + uz * s - ux * o; return [x, g.height(x, z) + y, z]; }, set = new Map(), turn = Math.atan2(ux, uz), H = b.half, wide = H - 2.6;
    const put = (m, geo) => { if (!set.has(m)) set.set(m, []); geo.deleteAttribute('uv'); set.get(m).push(geo.index ? geo.toNonIndexed() : geo); };
    const quads = (m, p) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.computeVertexNormals(); put(m, geo); };
    const A0 = l * 0.27, A1 = l * 0.76, arch = (s) => { const [p, q] = s < A0 ? [-6, A0] : s < A1 ? [A0, A1] : [A1, l + 6]; return -1.3 - 2.5 * (Math.abs((2 * (s - p)) / (q - p) - 1)) ** 2.2; }; // deep over the piers, slim between them
    const strip = (m, o0, y0, o1, y1) => { const p = [], v = (f, s) => (typeof f === 'function' ? f(s) : f); for (let s = -b.over + 0.2; s < l + b.over - 0.5; s += 3) { const e = Math.min(s + 3, l + b.over - 0.2), A = at(s, o0, v(y0, s)), B = at(s, o1, v(y1, s)), C = at(e, o1, v(y1, e)), D = at(e, o0, v(y0, e)); p.push(...A, ...B, ...C, ...A, ...C, ...D); } quads(m, p); };
    strip(road, -wide, 0.1, wide, 0.1); strip(shade, -H, -1.3, H, -1.3);
    for (const k of [-1, 1]) {
      strip(walk, k * wide, 0.05, k * wide, 0.24); strip(walk, k * wide, 0.24, k * H, 0.24);
      strip(paint, k * H, 0.28, k * H, arch); strip(shade, k * H * 0.5, -1.2, k * H * 0.5, arch);
      for (const y of [0.42, 0.62, 0.82]) strip(paint, k * H, y, k * H, y + 0.05); strip(paint, k * H, 1.06, k * H, 1.2); strip(paint, k * (H - 0.12), 1.2, k * (H + 0.06), 1.2);
    }
    const bar = (m, s, o, w, h, d, y) => put(m, new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(...at(s, o, y)));
    for (const k of [-1, 1]) for (let s = -b.over + 1; s < l + b.over - 1; s += 1.9) bar(paint, s, k * H, 0.1, 1.05, 0.1, 0.72);
    for (const s of [A0, A1]) { const [x, y, z] = at(s, 0); const h = y - 1.3 - level + 3; put(stone, new THREE.BoxGeometry(H * 2 + 1, h, 4.4).rotateY(turn).translate(x, level - 3 + h / 2, z)); }
    // Round tower beside the south pier, square one beside the north; bastions with curved rails at the other corners.
    const out = H + 3.1, tower = (s, o, round) => {
      const [x, y, z] = at(s, Math.sign(o) * (H - 1)), n = round ? 22 : 4, spin = round ? 0 : Math.PI / 4 + turn, [cx, , cz] = at(s, o), k = round ? 1 : 1.3, top = y + 3.1, base = level - 3;
      const drum = (m, r0, r1, y0, y1) => { const c = new THREE.CylinderGeometry(r1 * k, r0 * k, y1 - y0, n, 1); if (!round) c.rotateY(spin); put(m, c.translate(cx, (y0 + y1) / 2, cz)); };
      drum(stone, 4.7, 3.55, base, top); drum(stone, 3.9, 3.9, top, top + 0.35); drum(brown, 3.6, 3.7, top + 0.35, top + 2.9); drum(pane, 3.45, 3.45, top + 2.9, top + 4); drum(brown, 4.3, 4.3, top + 4, top + 4.35); drum(slate, 4.25, 0.25, top + 4.35, top + 5.9);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; if (round) put(brown, new THREE.BoxGeometry(0.16, 1.1, 0.16).translate(cx + Math.cos(a) * 3.55, top + 3.45, cz + Math.sin(a) * 3.55)); }
      put(white, new THREE.CylinderGeometry(0.05, 0.07, 5.4, 6).translate(cx, top + 8.2, cz)); put(L(0xb22234), new THREE.BoxGeometry(1.5, 0.85, 0.02).rotateY(0.6).translate(cx + 0.62, top + 10.3, cz - 0.43)); put(L(0x3c3b6e), new THREE.BoxGeometry(0.6, 0.45, 0.04).rotateY(0.6).translate(cx + 0.27, top + 10.5, cz - 0.19));
      if (round) for (const a of [turn, turn + Math.PI, turn + Math.PI / 2 * Math.sign(-o), turn - Math.PI / 2 * Math.sign(-o)]) { const X = Math.sin(a), Z = Math.cos(a), face = (m, r, d, h) => put(m, new THREE.CylinderGeometry(r, r, 0.1, 24).rotateX(Math.PI / 2).rotateY(a).translate(cx + X * d, h, cz + Z * d)); face(black, 0.98, 3.66, top + 1.7); face(white, 0.86, 3.72, top + 1.7); for (const [t, q] of [[0.52, 0.5], [2.6, 0.7]]) put(black, new THREE.BoxGeometry(0.08, q, 0.04).translate(0, q / 2, 0).rotateZ(-t).rotateY(a).translate(cx + X * 3.8, top + 1.7, cz + Z * 3.8)); }
    };
    tower(A0, -out, true); tower(A1, out, false);
    for (const [s, k] of [[A0, 1], [A1, -1]]) {
      const [x, y, z] = at(s, k * (H + 1.6)), h = y + 0.24 - level + 3; put(stone, new THREE.CylinderGeometry(5, 5.4, h, 22).translate(x, level - 3 + h / 2, z));
      for (const u of [0.45, 0.75, 1.13]) { const ring = new THREE.TorusGeometry(4.9, 0.05, 4, 20, Math.PI).rotateX(Math.PI / 2).rotateY(Math.atan2(k * uz, -k * ux)); put(paint, ring.translate(x, y + u + 0.05, z)); }
    }
    for (const k of [-1, 1]) for (const s of [2, l * 0.5, l - 2]) { bar(black, s, k * (H - 0.6), 0.12, 6, 0.12, 3); bar(black, s, k * (H - 0.6), 0.9, 0.08, 0.08, 5.9); for (const q of [-0.4, 0.4]) put(white, new THREE.SphereGeometry(0.17, 8, 6).translate(...at(s + q * 0.02, k * (H - 0.6) + q, 5.7))); }
    for (const [m, list] of set) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = m !== shade; mesh.receiveShadow = true; mesh.userData.own = true; this.group.add(mesh); }
  }

  /** Bridges the course runs under. */
  addOverpasses(route) {
    this.decks = [];
    const g = this.ground, set = new Map(), M = this.matOver ??= Object.fromEntries(Object.entries({ stone: 0xbdb8ac, road: 0x4b4d50, steel: 0x59646a, rust: 0x5a4a42, pane: 0x8fb0bd, white: 0xe6e4dc }).map(([k, c]) => [k, new THREE.MeshLambertMaterial({ color: c })])), bank = this.matArea.park;
    const put = (m, geo) => { if (!set.has(m)) set.set(m, []); set.get(m).push(geo.index ? geo.toNonIndexed() : geo); };
    for (const b of OVERPASSES) {
      const A = route.project(b.from), B = route.project(b.to), mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2; let L = Math.hypot(B.x - A.x, B.z - A.z); if (g.distanceToRoute(mx, mz, 520) >= L / 2 + 30) continue;
      const ux = (B.x - A.x) / L, uz = (B.z - A.z) / L, turn = Math.atan2(ux, uz), high = b.style === 'viaduct', at = (s, o = 0) => [mx + ux * s + uz * o, mz + uz * s - ux * o], under = [];
      for (let s = -L / 2; s <= L / 2; s += 2) { const [x, z] = at(s); if (g.distanceToRoute(x, z, 8) < 5) under.push({ s, y: g.height(x, z) }); } if (!under.length) continue;
      let s0 = -L / 2, s1 = L / 2; // abutments never stand on the course
      if (!high) { for (let i = 0; i < 14 && under[0].s - s0 < 6; i++) s0 -= 1; for (let i = 0; i < 14 && s1 - under.at(-1).s < 6; i++) s1 += 1; }
      const clear = Math.max(...under.map((u) => u.y)) + (b.style === 'glass' ? 5.6 : 5), y0 = Math.max(clear, g.height(...at(s0)) + (high ? 1 : 0)), y1 = Math.max(clear, g.height(...at(s1)) + (high ? 1 : 0)), y = high ? Math.max(y0, y1, clear + 6) : Math.max(y0, y1), W = b.wide, thick = b.style === 'foot' ? 0.5 : 1.2;
      const bar = (m, w, h, d, s, o, up) => { const [x, z] = at(s, o); put(m, new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, up + h / 2, z)); }, mid = (s0 + s1) / 2, long = s1 - s0;
      if (b.style === 'glass') { bar(M.pane, W, 2.7, long, mid, 0, y); bar(M.white, W + 0.4, 0.5, long, mid, 0, y - 0.5); bar(M.white, W + 0.4, 0.4, long, mid, 0, y + 2.7); for (let s = s0; s <= s1; s += 3) bar(M.white, W + 0.2, 2.7, 0.18, s, 0, y); }
      else {
        const side = b.style === 'rail' ? M.rust : b.style === 'foot' ? M.steel : M.stone; bar(side, W, thick, long, mid, 0, y); if (b.style !== 'foot') bar(b.style === 'rail' ? M.rust : M.road, W - 1, 0.06, long, mid, 0, y + thick);
        for (const k of [-1, 1]) { const o = k * (W / 2 - 0.15); if (b.style === 'rail') bar(M.rust, 0.35, 1.1, long, mid, o, y + thick - 0.2); else if (b.style === 'foot') { bar(M.steel, 0.07, 0.07, long, mid, o, y + 1.6); for (let s = s0; s <= s1; s += 1.2) bar(M.steel, 0.05, 1.15, 0.05, s, o, y + 0.5); } else { bar(M.stone, 0.3, 0.75, long, mid, o, y + thick); bar(M.steel, 0.08, 0.08, long, mid, o, y + thick + 1.15); } }
        if (b.style === 'road') for (const k of [-0.36, -0.12, 0.12, 0.36]) bar(M.steel, 0.45, 0.9, long, mid, k * W, y - 0.9);
      }
      const foot = (s) => { let low = Infinity; for (const o of [-W / 2, 0, W / 2]) low = Math.min(low, g.height(...at(s, o))); return low - 1; };
      if (high) for (let s = s0 + 14; s < s1; s += 28) { let q = s; for (const d of [0, 6, -6, 11, -11]) if (Math.min(...[-W / 2, 0, W / 2].map((o) => g.distanceToRoute(...at(s + d, o), 12))) > 6) { q = s + d; break; } const f = foot(q); if (y - f < 2) continue; for (const o of [-0.34, 0.34]) { const [x, z] = at(q, o * W); put(M.stone, new THREE.CylinderGeometry(0.9, 1.1, y - f, 10).translate(x, (y + f) / 2, z)); } bar(M.stone, W, 1.5, 1.8, q, 0, y - 1.5); }
      else for (const [s, k] of [[s0, -1], [s1, 1]]) {
        const f = foot(s); if (b.style !== 'glass') bar(M.stone, W, y - f, 1.2, s + k * 0.6, 0, f); if (b.style !== 'glass') for (const o of [-1, 1]) for (let i = 0; i < 6 && g.distanceToRoute(...at(s + k * 0.8, o * (W / 2 + 0.5 + i)), 9) > 4.6; i++) bar(M.stone, 1, Math.max(0.4, (y + thick - f) * (1 - (i + 0.5) / 6)), 1.2, s + k * 0.8, o * (W / 2 + 0.5 + i), f); if (b.style === 'glass') continue;
        // Earth behind the abutment, sloping to the land; short of the course wherever that comes near.
        let run = 0; const land = (d) => g.height(...at(s + k * d)); while (run < 40 && y + thick - land(run) > run * 0.16 + 0.2 && Math.min(...[-W / 2 - 3, 0, W / 2 + 3].map((o) => g.distanceToRoute(...at(s + k * (run + 2), o), 12))) > 6) run += 2; if (run < 3) continue;
        const p = [], uv = [], v = (d, o, h) => { const [x, z] = at(s + k * d, o); return [x, h, z]; }, T = y + thick, e = Math.max(land(run) - 0.2, T - run * 0.16 - 3), H = W / 2, q = (...c) => { for (const i of k > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) p.push(...c[i]); };
        const a0 = v(1, -H, T), a1 = v(1, H, T), b0 = v(run, -H, e), b1 = v(run, H, e), w = 6, c0 = v(1, -H - w, f), c1 = v(1, H + w, f), d0 = v(run, -H - 1, e - 2), d1 = v(run, H + 1, e - 2);
        q(a0, a1, b1, b0); q(c0, a0, b0, d0); q(a1, c1, d1, b1); q(b0, b1, d1, d0); for (let i = 0; i < p.length; i += 3) uv.push((p[i] + p[i + 1] * 0.8) / 2.4, (p[i + 2] + p[i + 1] * 0.8) / 2.4);
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals(); put(bank, geo);
        if (b.style !== 'foot') { const m = Math.hypot(run - 1, T - e), lay = new THREE.BoxGeometry(W - 3, 0.12, m).rotateX(k * Math.atan2(T - e, run - 1)).rotateY(turn), [x, z] = at(s + k * (run + 1) / 2); put(M.road, lay.translate(x, (T + e) / 2 + 0.05, z)); }
      }
      this.decks.push({ x: mx, z: mz, ux, uz, half: (high ? L / 2 : Math.max(-s0, s1)) + 1, wide: W / 2 + 3 });
      this.tracks.add([-1, 1].map((k) => { const [x, z] = at(k * (high ? L / 2 : L / 2 + 18)); return { x, z }; }), W / 2 + 3);
    }
    for (const [m, list] of set) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); }
  }

  /** Docks and moored boats, wherever there really is water under them. */
  addHarbour(route) {
    const g = this.ground, docks = DOCKS.map((d) => d.map(route.project)).filter((d) => d.some((p) => g.distanceToRoute(p.x, p.z, 420) < 420)); if (!docks.length) return;
    const wet = (x, z) => { const t = this.terrain?.at(x, z); if (t && t.shore === t.shore && g.height(x, z) < t.shore - 0.2) return t.shore; const r = this.rivers.find((q) => q.hit(x, z)); return r ? r.level : NaN; };
    const planks = [], boats = [[], []]; let k = 0;
    for (const d of docks) for (let i = 1; i < d.length; i++) {
      const a = d[i - 1], b = d[i], long = Math.hypot(b.x - a.x, b.z - a.z), way = Math.atan2(b.x - a.x, b.z - a.z), ux = Math.sin(way), uz = Math.cos(way), y = wet((a.x + b.x) / 2, (a.z + b.z) / 2); if (y !== y) continue;
      planks.push(new THREE.BoxGeometry(2, 0.3, long).rotateY(way).translate((a.x + b.x) / 2, y + 0.55, (a.z + b.z) / 2));
      if (long > 26 && long < 60) for (let s = 3; s < long - 2; s += 5) for (const side of [-1, 1]) {
        k++; if (hash(k, 3, 7) < 0.22) continue; const x = a.x + ux * s + uz * side * 6.6, z = a.z + uz * s - ux * side * 6.6, h = wet(x, z); if (h !== h || g.distanceToRoute(x, z, 12) < 9) continue;
        boats[hash(k, 5, 1) < 0.55 ? 0 : 1].push({ x, y: h, z, a: way + (side * Math.PI) / 2, k: 0.85 + hash(k, 9, 2) * 0.35 });
      }
    }
    if (planks.length) { const m = new THREE.Mesh(mergeGeometries(planks), new THREE.MeshLambertMaterial({ color: 0x9c9182 })); m.receiveShadow = m.userData.own = true; this.group.add(m); }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    boatShapes().forEach((geo, i) => { const list = boats[i]; if (!list.length) return; const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), list.length); list.forEach((b, j) => m.setMatrixAt(j, M.compose(new THREE.Vector3(b.x, b.y, b.z), q.setFromAxisAngle(up, b.a), new THREE.Vector3(b.k, b.k, b.k)))); m.userData.own = true; m.computeBoundingSphere(); this.group.add(m); });
  }

  /** Beaches and signs built into the app. */
  addPlaces(route) {
    if (!route.project) return; const g = this.ground, r = route;
    for (const { pts } of BEACHES) { const q = pts.map(route.project); if (!q.some((p) => g.distanceToRoute(p.x, p.z, 400) < 400)) continue; const s = bounded({ kind: 'beach', pts: q, holes: null }); this.grounds.push(s); this.addArea({ ...s, holes: [] }); }
    this.addHarbour(route); this.areas = [...this.grounds];
    for (const sign of SIGNS) {
      const at = route.project(sign); let i = 0; while (i < r.n && Math.hypot(r.x[i] - at.x, r.z[i] - at.z) > sign.within) i++;
      if (i === r.n) continue;
      let d = Math.min(r.length - 60, Math.max(75, i * r.step)), side = 0;
      for (let k = 0; k < 12 && !side; k++, d += 9) { const p = this.spot(d, 0), left = (at.x - p.x) * Math.cos(p.a) - (at.z - p.z) * Math.sin(p.a) > 0 ? 1 : -1; side = [left, -left].find((o) => { const s = this.spot(d, o * 6.4); return g.distanceToRoute(s.x, s.z, 10) > 4.5 && !g.bridges.some((b) => { const [a, o, l] = Ground.onDeck(b, s.x, s.z); return a > -20 && a < l + 20 && Math.abs(o) < 16; }) && !this.rivers.some((q) => q.hit(s.x, s.z)); }) ?? 0; if (side) break; }
      if (side) this.addSign(this.spot(d, side * 6.4), sign);
    }
  }

  addSign(s, { text, color }) {
    const c = document.createElement('canvas'), W = 3.4, H = 1.05; c.width = 1024; c.height = 316; const q = c.getContext('2d');
    q.fillStyle = color; q.fillRect(0, 0, 1024, 316); q.strokeStyle = '#f3ead2'; q.lineWidth = 10; q.strokeRect(20, 20, 984, 276); q.fillStyle = '#f8f1de'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '700 170px "Barlow Condensed", sans-serif'; q.fillText(text, 512, 166, 920);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const g = new THREE.Group(), face = new THREE.Mesh(new THREE.PlaneGeometry(W, H).translate(0, 1.55, 0.07), new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.15 })), wood = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(W + 0.08, H + 0.08, 0.1).translate(0, 1.55, 0), ...[-1, 1].map((k) => new THREE.BoxGeometry(0.16, 2.9, 0.16).translate(k * (W / 2 + 0.1), 0.85, 0))]), new THREE.MeshLambertMaterial({ color: 0x5b4630 }));
    for (const m of [face, wood]) { m.userData.own = m.castShadow = true; g.add(m); } g.position.set(s.x, s.y, s.z); g.rotation.y = s.a + Math.PI; this.group.add(g);
    this.tracks.add([{ x: s.x, z: s.z }, { x: s.x + 0.1, z: s.z }], 5);
  }

  clear() {
    if (!this.group) return;
    for (const g of this.chunks.values()) this.drop(g);
    this.group.traverse((o) => { o.geometry?.dispose(); if (o.userData.own) { o.material.map?.dispose(); o.material.dispose(); } });
    this.scene.remove(this.group);
    this.group = null; this.map = null; this.day = null; this.tufts.count = 0;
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
    const known = this.rivers; this.map.water = this.map.water.filter((w) => !known.some((q) => q.pts.filter((p) => w.hit(p.x, p.z)).length > q.pts.length * 0.3));
    for (const w of this.map.water) this.addWater(w);
    this.map.water.unshift(...known); this.ground.water = this.map.water; this.ground.cache.clear(); this.tuftAt = null;
    this.areas = map.areas.filter((s) => s.kind !== 'parking' || !this.lighthouses.some((l) => l.lots && Math.hypot(s.pts[0].x - l.x, s.pts[0].z - l.z) < l.open)).map((s) => bounded({ ...s, holes: null })); // nothing grows inside a running track either
    for (const s of this.areas) this.addArea(map.areas.find((q) => q.pts === s.pts)); this.areas.push(...this.grounds);
    for (const l of map.lighthouses) this.addLighthouse(l);
    // The tower stands in for its own footprint.
    this.map.buildings = this.map.buildings.filter((b) => !this.lighthouses.some((l) => l.covers?.some((s) => s.hit(b.pts.reduce((a, p) => a + p.x, 0) / b.pts.length, b.pts.reduce((a, p) => a + p.z, 0) / b.pts.length)) || (b.hit(l.x, l.z) && (l.keepOff || bestBox(b.pts).area < 160)) || (l.keepOff && b.pts.every((p) => Math.hypot(p.x - l.x, p.z - l.z) < l.keepOff))));
    // The bridge's own towers are mapped as buildings too.
    this.map.buildings = this.map.buildings.filter((b) => !this.ground.bridges?.some((k) => b.pts.some((p) => { const [s, o, l] = Ground.onDeck(k, p.x, p.z); return s > -5 && s < l + 5 && Math.abs(o) < k.half + 9; })));
    // Roads that cross on a bridge must not also lie across the course.
    const under = (p) => (this.decks ?? []).some((d) => { const s = (p.x - d.x) * d.ux + (p.z - d.z) * d.uz, o = (p.x - d.x) * d.uz - (p.z - d.z) * d.ux; return Math.abs(s) < d.half && Math.abs(o) < d.wide; });
    if (this.decks?.length) for (const k of ['roads', 'paths']) map[k] = map[k].flatMap((r) => {
      const runs = [[]], pts = []; r.pts.forEach((p, i) => { const a = r.pts[i - 1]; if (a) { const n = Math.ceil(Math.hypot(p.x - a.x, p.z - a.z) / 5); for (let j = 1; j < n; j++) { const q = { x: a.x + ((p.x - a.x) * j) / n, z: a.z + ((p.z - a.z) * j) / n }; if (under(q) !== under(a) || under(q) !== under(p)) pts.push(q); } } pts.push(p); });
      const u = r.pts.at(-1), v = r.pts[0], l = Math.hypot(u.x - v.x, u.z - v.z) || 1, along = (this.decks ?? []).some((d) => Math.abs((u.x - v.x) * d.ux + (u.z - v.z) * d.uz) / l > 0.6 && r.pts.some((p) => under(p)));
      if (!along && !pts.some(under)) return [r]; if (!along) return [r]; // the way beneath stays whole
      for (const p of pts) if (under(p)) { if (runs.at(-1).length) runs.push([]); } else runs.at(-1).push(p);
      return runs.filter((x) => x.length > 1).map((x) => ({ ...r, pts: x }));
    });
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
    this.setRaceDay(this.racing); // now that walls and water are known
  }

  addLighthouse({ x, z, height, make, keepOff, base, lots, open, reach = 1500, covers }) {
    const r = this.route; let near = Infinity; for (let i = 0; i < r.n; i += 8) near = Math.min(near, Math.hypot(r.x[i] - x, r.z[i] - z)); if (near >= reach) return;
    // Map data gives a more exact spot for one that is already standing.
    let spot = make ? null : this.lighthouses.find((l) => Math.hypot(l.x - x, l.z - z) < 200 && !l.covers);
    if (!spot) this.lighthouses.push(spot = { tower: make?.() ?? makeLighthouse(height), keepOff, lots, open, reach, covers: covers?.map((p) => bounded({ kind: 'skyline', holes: null, pts: Array.from({ length: p.length / 2 }, (_, i) => ({ x: x + p[i * 2], z: z + p[i * 2 + 1] })) })) });
    spot.x = x; spot.z = z;
    spot.tower.position.set(x, this.ground.height(x, z), z); this.group.add(spot.tower);
    this.tracks.add([{ x, z }, { x: x + 0.1, z }], Math.min(36, spot.keepOff ?? 7)); // keeps plants off its base
    if (!base) return; lots ??= [];
    const lay = (l) => bounded({ kind: 'parking', holes: null, pts: l.map(([a, b]) => ({ x: x + a, z: z + b })) });
    this.grounds.push(lay(base)); for (const l of lots) { const s = lay(l); if (s.pts.some((p) => this.ground.distanceToRoute(p.x, p.z, 10) < 5)) continue; this.grounds.push(s); this.addArea({ ...s, holes: [] }, true); }
    this.areas.push(...this.grounds);
  }

  /** Mown grass, sand and tarmac, cut to shape and draped over the land. */
  addArea({ kind, pts, holes = [] }, whole = false) {
    if (kind === 'football') { this.addFootball(pts); return; }
    const lift = { course: 0.02, fairway: 0.04, tee: 0.06, green: 0.06, bunker: 0.08, park: 0.01, pitch: 0.03, playground: 0.04, track: 0.05, beach: 0.04, parking: 0.05 }[kind], g = this.ground, pos = [], uv = [];
    const drape = (a, b, c, seen = false) => {
      const d = [[a, b, c], [b, c, a], [c, a, b]].map((t) => [Math.hypot(t[0].x - t[1].x, t[0].z - t[1].z), t]).sort((p, q) => q[0] - p[0])[0];
      if (d[0] < 90 && !seen) { seen = true; if (g.distanceToRoute((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3, 400) >= 400) return; } // big parks reach far out of sight
      if (d[0] > 6) { const [p, q, r] = d[1], m = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }; drape(p, m, r, seen); drape(m, q, r, seen); return; }
      for (const p of (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) > 0 ? [a, c, b] : [a, b, c]) { pos.push(p.x, g.height(p.x, p.z) + lift, p.z); uv.push(p.x / 2.4, p.z / 2.4); }
    };
    const flat = (l) => l.map((p) => new THREE.Vector2(p.x, p.z)), all = [pts, ...holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(flat(pts), holes.map(flat))) drape(...t.map((i) => all[i]), whole);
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

  /** A pair of tall flags at every mile and every kilometre, with the mile number painted on the road. */
  addMarkers() {
    const r = this.route, W = 0.92, H = 2.75, name = (r.name ?? '').toUpperCase();
    const own = (mesh) => { mesh.userData.own = true; this.group.add(mesh); return mesh; };
    const print = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; draw(g); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map; };
    const font = (g, size) => { g.font = `700 ${size}px "Barlow Condensed", sans-serif`; }, poles = [], bags = [];
    const flags = (d, top, big, color) => {
      const map = print(192, 576, (g) => {
        g.fillStyle = color; g.fillRect(0, 0, 192, 576); const shade = g.createLinearGradient(0, 0, 192, 0); [0, 0.14, 0, 0.12, 0].forEach((v, i) => shade.addColorStop(i / 4, `rgb(0 0 0 / ${v})`)); g.fillStyle = shade; g.fillRect(0, 0, 192, 576);
        g.fillStyle = '#fff'; font(g, 78); g.fillText(top, 96, 76, 168); font(g, 230); g.fillText(big, 96, 248, 172);
        font(g, 34); const lines = ['']; for (const w of name.split(' ')) { const t = `${lines[lines.length - 1]} ${w}`.trim(); if (g.measureText(t).width > 164 && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; }
        lines.slice(0, 4).forEach((t, i) => g.fillText(t, 96, 512 + (i - (Math.min(4, lines.length) - 1)) * 36, 172));
      });
      const face = (back) => { const c = new THREE.PlaneGeometry(W, H, 6, 1); if (back) c.rotateY(Math.PI); const p = c.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / W + 0.5) * 5) * 0.05); c.computeVertexNormals(); return c; }, cloth = mergeGeometries([face(false), face(true)]); // printed on both sides
      const mat = new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 });
      for (const side of [-1, 1]) {
        const s = this.spot(d, side * 3.95); if (this.ground.distanceToRoute(s.x, s.z, 8) < 3) continue; // another stretch of the course runs there
        const ux = Math.cos(s.a), uz = -Math.sin(s.a), flag = own(new THREE.Mesh(cloth, mat)); flag.castShadow = true;
        flag.position.set(s.x + ux * (W / 2) * side, s.y + 0.62 + H / 2, s.z + uz * (W / 2) * side); flag.rotation.y = s.a + Math.PI;
        poles.push(new THREE.CylinderGeometry(0.018, 0.026, H + 0.72, 6).translate(s.x, s.y + (H + 0.72) / 2, s.z), new THREE.CylinderGeometry(0.012, 0.012, W, 5).rotateZ(Math.PI / 2).rotateY(s.a).translate(s.x + ux * (W / 2) * side, s.y + 0.62 + H, s.z + uz * (W / 2) * side));
        bags.push(new THREE.SphereGeometry(0.2, 9, 6).scale(1.25, 0.5, 0.9).translate(s.x, s.y + 0.07, s.z));
      }
    };
    const paint = (d, text) => {
      const map = print(192, 384, (g) => { g.lineJoin = 'round'; font(g, 380); g.strokeStyle = '#f4f4ee'; g.lineWidth = 26; g.fillStyle = '#1d3f7c'; g.strokeText(text, 96, 206, 150); g.fillText(text, 96, 206, 150); });
      const s = this.spot(d, -1.35), t = this.spot(d + 1.5, -1.35), u = this.spot(d - 1.5, -1.35), m = own(new THREE.Mesh(new THREE.PlaneGeometry(1.35, 3).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -18 })));
      m.receiveShadow = true; m.position.set(s.x, (t.y + u.y) / 2 + 0.045, s.z); m.rotation.order = 'YXZ'; m.rotation.set(Math.atan2(t.y - u.y, 3), s.a + Math.PI, 0);
    };
    for (let i = 1; i * 1609.344 < r.length - 15; i++) { flags(i * 1609.344, 'MILE', String(i), '#1b2350'); paint(i * 1609.344 - 4, String(i)); }
    for (let i = 1; i * 1000 < r.length - 15; i++) flags(i * 1000, 'KM', String(i), '#a3222c');
    if (!this.facts || !this.racing) flags(r.length - 0.5, 'FINISH', '★', '#1f6b45');
    if (poles.length) own(new THREE.Mesh(mergeGeometries(poles), new THREE.MeshLambertMaterial({ color: 0x15171a }))).castShadow = true;
    if (bags.length) own(new THREE.Mesh(mergeGeometries(bags), new THREE.MeshLambertMaterial({ color: 0x1b1c20 })));
  }

  buildChunk(ci, cj) {
    const g = this.ground, group = new THREE.Group(), x0 = ci * SIZE, z0 = cj * SIZE, n = CHUNK + 1;
    const overlaps = (s) => s.x1 >= x0 && s.x0 <= x0 + SIZE && s.z1 >= z0 && s.z0 <= z0 + SIZE;
    // Every lattice point's real water level, so land and lake meet along the true shoreline.
    const levels = [], wetAt = (x, z) => { const q = this.terrain?.at(x, z); return !!q && q.shore === q.shore && g.height(x, z) < q.shore + 0.35; };
    let lake = NaN;
    if (this.terrain?.hasWater) for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) { const q = this.terrain.at(x0 + i * CELL, z0 + j * CELL); if (q && q.shore === q.shore) levels.push(q.shore); }
    if (levels.length) { levels.sort((a, b) => a - b); lake = levels[levels.length >> 1]; }
    const water = (this.map?.water ?? this.rivers).filter(overlaps), woods = this.map?.woods.filter(overlaps) ?? [];
    const buildings = this.map?.buildings.filter(overlaps) ?? [], areas = this.areas.filter(overlaps);
    const pos = [], nor = [], uv = [], col = [], idx = [], c = new THREE.Color();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL, wi = ci * CHUNK + i, wj = cj * CHUNK + j;
      const patch = Math.sin(x / 61 + 1) * Math.sin(z / 83) + Math.sin(x / 23 + z / 31) * 0.5, dry = 0.5 + patch * 0.28 + hash(wi, wj) * 0.2;
      const [gr, gg, gb] = GROUND[this.season]; c.setRGB(gr + dry * 0.2, gg + dry * 0.1, gb + dry * 0.07);
      const wood = woods.some((w) => w.hit(x, z)); if (wood) { if (this.season === 'autumn') c.lerp(FALLEN, 0.7); c.multiplyScalar(0.6); }
      if (this.season === 'snow') c.lerp(SNOW, Math.min(1, Math.max(0.3, 0.97 + patch * 0.14 - (wood ? 0.12 : 0))));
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
      const open = this.lighthouses.some((l) => l.open && Math.hypot(l.x - x, l.z - z) < l.open) || !this.map && this.sights.some((s) => s.pts.some((q) => Math.hypot(q.x - x, q.z - z) < Math.min(260, s.within))), wooded = this.map ? woods.some((w) => w.hit(x, z)) : !open && grove > 0.7;
      if (roll > (wooded ? 0.8 : open ? 0.025 : this.map ? 0.1 : 0.15)) continue;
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
    const water = this.map?.water ?? this.rivers, buildings = this.map?.buildings ?? [], close = (s) => s.x1 > x - R && s.x0 < x + R && s.z1 > z - R && s.z0 < z + R;
    const mown = this.areas.filter(close), solid = [...water, ...buildings, ...mown.filter((s) => !LOW.has(s.kind))].filter(close), P = new THREE.Vector3(), size = new THREE.Vector3();
    let n = 0;
    for (let i = Math.floor((x - R) / S); i <= (x + R) / S; i++) for (let j = Math.floor((z - R) / S); j <= (z + R) / S; j++) {
      const px = (i + hash(i, j, 21)) * S, pz = (j + hash(i, j, 22)) * S, d = Math.hypot(px - x, pz - z), roll = hash(i, j, 23);
      if (n >= 5200 || d > R || (this.season === 'snow' && hash(i, j, 26) > 0.22) || roll < d / R - 0.25 || this.tracks.blocked(px, pz, 0.35) || solid.some((s) => s.hit(px, pz))) continue;
      if (this.terrain?.hasWater) { const w = this.terrain.at(px, pz); if (w && w.shore === w.shore && this.ground.height(px, pz) < w.shore + 0.7) continue; }
      q.setFromAxisAngle(up, roll * 40);
      const k = (0.4 + hash(i, j, 24) * 0.6) * Math.min(1, (R - d) / 6) * (mown.some((s) => s.hit(px, pz)) ? 0.45 : 1);
      this.tufts.setMatrixAt(n, m.compose(P.set(px, this.ground.height(px, pz), pz), q, size.setScalar(k)));
      const v = 0.8 + hash(i, j, 25) * 0.35; this.tufts.setColorAt(n++, c.setRGB(...BLADES[this.season].map((q) => q * v)));
    }
    this.tufts.count = n; this.tufts.instanceMatrix.needsUpdate = true; if (this.tufts.instanceColor) this.tufts.instanceColor.needsUpdate = true;
  }

  /** Look to the side by dragging; `held` while the finger is down. */
  glance(dx, dy, held) { this.held = held; this.aside = Math.max(-2.6, Math.min(2.6, this.aside + dx * 0.0045)); this.tilt = Math.max(-0.5, Math.min(0.7, this.tilt + dy * 0.003)); }

  /** A named place the runner has just come up to, once each time: { name, side }. */
  passing(d) {
    const p = this.spot(d, 0); let found = null;
    for (const s of this.sights) {
      let best = Infinity, at = null; for (const q of s.pts) { const g = Math.hypot(q.x - p.x, q.z - p.z); if (g < best) { best = g; at = q; } }
      const dx = at.x - p.x, dz = at.z - p.z, ahead = dx * Math.sin(p.a) + dz * Math.cos(p.a), left = dx * Math.cos(p.a) - dz * Math.sin(p.a);
      if (best > s.within * 1.25) s.told = false; else if (!s.told && best < s.within && ahead > -best * 0.3 && !found) { s.told = true; found = { name: s.name, side: Math.abs(left) < best * 0.42 ? 'ahead' : left > 0 ? 'left' : 'right' }; }
    }
    return found;
  }

  /** 1 beside open water, falling to 0 about 120 m away. */
  nearWater(x, z) {
    if (!this.terrain?.hasWater) return 0;
    for (const d of [15, 35, 60, 90, 120]) for (let i = 0; i < 10; i++) { const X = x + Math.cos(i * 0.628) * d, Z = z + Math.sin(i * 0.628) * d, q = this.terrain.at(X, Z); if (q && q.shore === q.shore && this.ground.height(X, Z) < q.shore) return 1 - d / 135; }
    return 0;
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

  /** Trees, ground and sunlight for the day this race was run. */
  dress(route) {
    const season = this.facts ? seasonOf(route.date) : 'summer', first = route.geo?.[0];
    const sun = this.facts && first ? sunAt(route.date, this.facts.hour, first.lat, first.lon) : { x: -0.62, y: 0.6, z: 0.42 }, flat = Math.hypot(sun.x, sun.z) || 1, high = Math.max(0.24, Math.asin(Math.min(1, sun.y / Math.hypot(sun.x, sun.y, sun.z)))); // never quite so low that everything is in shade
    SUN.set((sun.x / flat) * Math.cos(high), Math.sin(high), (sun.z / flat) * Math.cos(high));
    const warm = Math.min(1, Math.max(0, (high - 0.2) / 0.5)); this.sun.color.setRGB(1, 0.72 + warm * 0.12, 0.45 + warm * 0.19); this.sun.intensity = 3.1 + warm * 0.5; this.sun.sky.intensity = 1.95 - warm * 0.25;
    if (season === this.season) return;
    this.season = season; const snow = season === 'snow';
    for (const p of this.plants) { p.far[0][1].map.dispose(); for (const [geo, m] of [...p.near, ...p.far]) { geo.dispose(); m.dispose(); } }
    this.sun.position.set(-0.62, 0.6, 0.42); this.plants = makePlants(this.renderer, this.tex, this.sun, season);
    for (const k of ['course', 'fairway', 'tee', 'green', 'park', 'pitch', 'playground']) { const m = this.matArea[k]; m.userData.own ??= m.color.clone(); m.color.copy(m.userData.own); if (snow) m.color.lerp(SNOW, 0.9); else if (season === 'bare') m.color.lerp(new THREE.Color(0.42, 0.37, 0.22), 0.5); }
    this.matRoof.color.setScalar(snow ? 2.1 : 1);
  }

  /** Arches, aid stations, cheering and a field of runners, or an ordinary day. */
  setRaceDay(on) {
    this.racing = on; const r = this.route; if (!r) return;
    if (this.day) { this.day.group.traverse((o) => { o.geometry?.dispose(); if (o.userData.own) { o.material.map?.dispose(); o.material.dispose(); } }); this.group.remove(this.day.group); this.day = null; }
    const cold = this.season === 'snow' || this.season === 'bare';
    if (on && this.facts) this.day = new RaceDay(this, this.facts, { cold, name: r.name });
    this.setTraffic();
  }

  setTraffic() {
    const r = this.route, cold = this.season === 'snow' || this.season === 'bare'; let back = 0; for (const q of r.repeat) back += q ? 1 : 0;
    this.traffic = new Traffic(r.length, Date.now(), this.selves.length > 1 ? 1 : 0, { cold, ...(this.day ? { festive: this.facts.festive, patriot: this.facts.flags, field: this.facts.field, both: back > r.n * 0.2 } : {}) });
  }

  /** One figure per recorded run: [{ year, color }]. The first is the run this course came from. */
  setSelves(list) {
    const key = JSON.stringify(list);
    if (key === this.selvesKey) return;
    this.selvesKey = key;
    for (const { tag } of this.selves) if (tag) { this.tags.remove(tag); tag.material.map.dispose(); tag.material.dispose(); }
    this.selves = list.map(({ year, color }) => {
      const tag = list.length > 1 ? makeTag(year, color) : null; if (tag) this.tags.add(tag);
      return { p: { ...SELF, top: new THREE.Color(color).getHex(), phase: 0 }, tag, at: null, speed: 3.2 };
    });
    this.setTraffic();
  }

  /** Put the recorded runners at these distances, spread over the left of the road; null hides them. */
  placeSelves(at, time) {
    this.selves.forEach((s, i) => { s.at = null; if (s.tag) s.tag.visible = false; if (at) this.placeSelf(s, i, at[i], time, this.selves.length > 1 ? 0.9 + (i % 3) * 0.55 : 1.1, Math.floor(i / 3) * 1.4); });
  }

  placeSelf(self, row, d, time, lane, ahead) {
    const done = d >= this.route.length, at = this.spot(Math.min(this.route.length, d + ahead), lane);
    self.at = at; self.p.kind = done ? 'cheer' : 'run'; self.p.phase = done ? time * 5 : time * 8.6 + lane * 4;
    if (!self.tag) return;
    // Tags keep a readable size far off, and get out of the way close up.
    const far = this.camera.position.distanceTo(this.eye.set(at.x, at.y, at.z)), k = Math.max(1, far / 11); self.tag.visible = far > 2.5;
    self.tag.scale.set(0.62 * k, 0.25 * k, 1); self.tag.position.set(at.x, at.y + 1.95 + (0.13 + (row % 3) * 0.24) * k, at.z);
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
    const r = this.route, p = r.at(d), cx = Math.sin((this.look ?? 0) + this.aside), cz = Math.cos((this.look ?? 0) + this.aside), extras = this.selves.filter((s) => s.at);
    this.people.all.visible = true;
    if (this.company) { this.traffic.step(Math.min(dt, 0.25), d, speed); if (this.day) extras.push(...this.day.near(d, Math.min(dt, 0.25), this.fewer ? 16 : 44)); }
    this.people.eye = p;
    // Nobody well behind the camera, or too small to make out, is worth drawing.
    this.people.draw(this.company ? this.traffic.groups : [], (a, b) => this.spot(a, b), this.fewer, extras, (q) => { const x = q.x - p.x, z = q.z - p.z, f = x * cx + z * cz; return this.look == null || (f > -7 && x * x + z * z < 48400); });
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
    if (!this.held) this.aside *= Math.exp(-dt * 1.6), this.tilt *= Math.exp(-dt * 1.6); // eyes drift back to the road after a look around
    const fx = Math.sin(this.look + this.aside), fz = Math.cos(this.look + this.aside);
    this.camera.position.set(p.x - fz * sway, y + 1.8 + Math.abs(Math.sin(this.stride)) * bob, p.z + fx * sway);
    const ty = this.ground.height(p.x + fx * 30, p.z + fz * 30);
    const pitch = (ty - y) * 0.7;
    this.pitch = (this.pitch ?? pitch) + (pitch - (this.pitch ?? pitch)) * ease;
    this.camera.lookAt(p.x + fx * 30, y + 1.6 + this.pitch * Math.cos(this.aside) + Math.tan(this.tilt) * 30, p.z + fz * 30);
    this.growTufts(p.x, p.z); this.pace(dt);
    if ((this.listen = (this.listen ?? 0) - dt) < 0) { this.listen = 1.5; this.shore = this.nearWater(p.x, p.z); }
    // Beyond the camera's reach a landmark is drawn nearer and smaller, which looks the same.
    for (const l of this.lighthouses) if (l.reach > 1500) { const c = this.camera.position, h = l.home ??= l.tower.position.clone(), k = Math.min(1, 1500 / Math.hypot(h.x - c.x, h.z - c.z)); l.tower.position.copy(h).sub(c).multiplyScalar(k).add(c); l.tower.scale.setScalar(k); }
    // The shadow area travels with the runner, in whole steps so edges do not shimmer.
    const sx = Math.round((p.x + fx * 32) / 4) * 4, sz = Math.round((p.z + fz * 32) / 4) * 4, sy = Math.round(y / 4) * 4;
    this.sun.target.position.set(sx, sy, sz); this.sun.position.set(sx, sy, sz).addScaledVector(SUN, 120);
    if (this.motion) { this.sky.material.uniforms.time.value += dt; this.matWater.uniforms.time.value += dt; }
    this.renderer.render(this.scene, this.camera);
  }
}
