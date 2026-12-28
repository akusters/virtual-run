// First-person 3D world generated around a route.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CELL = 10, CHUNK = 16, SIZE = CELL * CHUNK, VIEW = 720; // metres
const REACH = 250, HASH = 50;
const SKY = 0xcfe0e6;

const hash = (a, b, s = 0) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function inside(pts, x, z) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}

function bounded(shape) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of shape.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  return { ...shape, x0, x1, z0, z1, hit: (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && inside(shape.pts, x, z) };
}

/** Ground height everywhere, blended from the route's own elevation profile. */
class Ground {
  constructor(route) {
    this.cells = new Map(); this.cache = new Map();
    this.mean = route.y.reduce((a, b) => a + b, 0) / route.n;
    for (let i = 0; i < route.n; i += 2) {
      const k = `${Math.floor(route.x[i] / HASH)},${Math.floor(route.z[i] / HASH)}`;
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k).push(route.x[i], route.y[i], route.z[i]);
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
    // Gentle invented relief, only away from the route where the real height is unknown.
    const away = Math.min(1, Math.max(0, (Math.sqrt(best) - 30) / 200));
    v = sum / w + away * 7 * (Math.sin(x / 97 + z / 180) + Math.sin(z / 71 - x / 230));
    this.cache.set(key, v);
    return v;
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

function skyTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'), k = g.createLinearGradient(0, 0, 0, 128);
  k.addColorStop(0, '#7fb0c9'); k.addColorStop(1, '#cfe0e6');
  g.fillStyle = k; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function tint(geometry, hex) {
  const c = new THREE.Color(hex), n = geometry.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(a, 3));
  geometry.deleteAttribute('uv');
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

function treeModels() {
  const trunk = (h) => tint(new THREE.CylinderGeometry(0.14, 0.24, h, 6).translate(0, h / 2, 0), 0x5b4a3c);
  const blob = (r, x, y, z, c) => tint(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), c);
  const cone = (r, h, y, c) => tint(new THREE.ConeGeometry(r, h, 8).translate(0, y, 0), c);
  return [
    mergeGeometries([trunk(3), blob(2.1, 0, 4.6, 0, 0x6f8f4a), blob(1.5, 1.2, 4, 0.5, 0x64843f), blob(1.4, -0.9, 5.6, -0.5, 0x7d9b54)]),
    mergeGeometries([trunk(1.6), cone(2, 3.6, 3, 0x35594a), cone(1.55, 3, 4.9, 0x3c6452), cone(1, 2.4, 6.6, 0x45705b)]),
  ];
}

function runner() {
  const mat = new THREE.MeshLambertMaterial({ color: 0xff8a4c }), dark = new THREE.MeshLambertMaterial({ color: 0x14282f });
  const skin = new THREE.MeshLambertMaterial({ color: 0xc99a7c });
  const g = new THREE.Group(), part = (geo, m, x, y, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; };
  const body = new THREE.Group(); body.rotation.x = 0.1;
  body.add(part(new THREE.CapsuleGeometry(0.19, 0.42, 4, 10), mat, 0, 1.2), part(new THREE.SphereGeometry(0.13, 14, 10), skin, 0, 1.68));
  g.add(body);
  // Limbs pivot at the hip and shoulder.
  g.userData.limbs = [[0.1, 0.92, 0.075, 0.74, dark, 1], [-0.1, 0.92, 0.075, 0.74, dark, -1], [0.26, 1.42, 0.05, 0.44, skin, -1], [-0.26, 1.42, 0.05, 0.44, skin, 1]].map(([x, y, r, l, m, s]) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0); pivot.userData.s = s;
    pivot.add(part(new THREE.CapsuleGeometry(r, l, 3, 8), m, 0, -l / 2)); g.add(pivot);
    return pivot;
  });
  g.visible = false;
  return g;
}

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = skyTexture();
    this.scene.fog = new THREE.Fog(SKY, 160, VIEW - 60);
    this.scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x77805a, 2));
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
    sun.position.set(-0.6, 0.7, 0.4);
    this.scene.add(sun);
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.3, VIEW + 400);
    this.trees = treeModels();
    const lit = (o = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
    this.matGround = lit({ flatShading: true });
    this.matTree = lit({ flatShading: true });
    this.matWall = lit({ side: THREE.DoubleSide });
    const lay = (color, k) => new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 2 });
    this.matRoad = lay(0x7d8180, 1); this.matPath = lay(0x5d6265, 2); this.matLine = lay(0xf1ead8, 3);
    this.ghost = runner(); this.scene.add(this.ghost);
    this.stride = 0; this.motion = true;
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  load(route, unit) {
    this.clear();
    this.route = route; this.ground = new Ground(route);
    this.chunks = new Map(); this.look = null;
    this.group = new THREE.Group(); this.scene.add(this.group);
    const line = Array.from({ length: route.n }, (_, i) => ({ x: route.x[i], z: route.z[i] }));
    this.addRibbon([{ pts: line, width: 5 }], this.matPath, 0.14);
    this.addDashes();
    this.addMarkers(unit);
  }

  clear() {
    if (!this.group) return;
    for (const g of this.chunks.values()) this.drop(g);
    this.group.traverse((o) => { o.geometry?.dispose(); if (o.userData.own) { o.material.map?.dispose(); o.material.dispose(); } });
    this.scene.remove(this.group);
    this.group = null; this.map = null;
  }

  drop(chunk) {
    this.scene.remove(chunk);
    chunk.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else o.geometry?.dispose(); });
  }

  /** Real buildings, roads, water and woods; replaces invented surroundings. */
  setMap(map) {
    this.map = { buildings: map.buildings.map(bounded), water: map.water.map(bounded), woods: map.woods.map(bounded) };
    // GPS drift can put the route through a wall, so leave those buildings out.
    this.map.buildings = this.map.buildings.filter((b) => {
      const r = this.route;
      for (let i = 0; i < r.n; i++) if (b.hit(r.x[i], r.z[i])) return false;
      return b.pts.every((p) => this.ground.distanceToRoute(p.x, p.z, 10) > 4);
    });
    this.addRibbon(map.roads, this.matRoad, 0.06);
    for (const g of this.chunks.values()) this.drop(g);
    this.chunks.clear();
  }

  addRibbon(lines, material, lift) {
    const pos = [], idx = [], g = this.ground;
    for (const { pts, width } of lines) {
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
          const o = (k / across - 0.5) * width, x = p.x + nx * o, z = p.z + nz * o;
          pos.push(x, g.height(x, z) + lift, z);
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
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, material);
    this.group.add(mesh);
  }

  addDashes() {
    const r = this.route, lines = [];
    for (let d = 4; d < r.length - 4; d += 9) lines.push({ pts: [r.at(d), r.at(d + 1.4), r.at(d + 2.8)], width: 0.14 });
    this.addRibbon(lines, this.matLine, 0.17);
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
      const x = p.x - Math.cos(a) * 3.4, z = p.z + Math.sin(a) * 3.4, y = this.ground.height(x, z);
      board.position.set(x, y + 2.3, z); board.rotation.y = a + Math.PI;
      post.position.set(x + Math.sin(a) * 0.08, y + 1.1, z + Math.cos(a) * 0.08);
      this.group.add(board, post);
    };
    for (let i = 1; i * unit.metres < r.length - 60; i++) sign(i * unit.metres, `${unit.label.toUpperCase()} ${i}`, '#24566b');
    sign(r.length - 0.5, 'FINISH', '#b8452a');
  }

  buildChunk(ci, cj) {
    const g = this.ground, group = new THREE.Group(), x0 = ci * SIZE, z0 = cj * SIZE, n = CHUNK + 1;
    const overlaps = (s) => s.x1 >= x0 && s.x0 <= x0 + SIZE && s.z1 >= z0 && s.z0 <= z0 + SIZE;
    const water = this.map?.water.filter(overlaps) ?? [], woods = this.map?.woods.filter(overlaps) ?? [];
    const buildings = this.map?.buildings.filter(overlaps) ?? [];
    const pos = [], col = [], idx = [], c = new THREE.Color(), blue = new THREE.Color(0x6d9db0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL, wi = ci * CHUNK + i, wj = cj * CHUNK + j;
      const patch = Math.sin(x / 61) * Math.sin(z / 83) * 0.03 + hash(wi, wj) * 0.025;
      c.setHSL(0.2 + patch, 0.3, 0.36 + patch);
      if (water.some((w) => w.hit(x, z))) c.copy(blue);
      pos.push(x, g.lattice(wi, wj), z); col.push(c.r, c.g, c.b);
      if (i < CHUNK && j < CHUNK) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, this.matGround));

    const spots = [[], []];
    for (let k = 0; k < 230; k++) {
      const x = x0 + hash(ci, cj, k * 3 + 1) * SIZE, z = z0 + hash(ci, cj, k * 3 + 2) * SIZE, roll = hash(ci, cj, k * 3 + 3);
      const grove = Math.sin(x / 70 + 2) + Math.sin(z / 55) + Math.sin((x + z) / 120);
      const wooded = this.map ? woods.some((w) => w.hit(x, z)) : grove > 0.7;
      if (roll > (wooded ? 0.8 : this.map ? 0.09 : 0.14)) continue;
      if (g.distanceToRoute(x, z, 12) < 7) continue;
      if (water.some((w) => w.hit(x, z)) || buildings.some((b) => b.hit(x, z))) continue;
      spots[hash(Math.floor(x / 90), Math.floor(z / 90), 5) > 0.55 ? 1 : 0].push(x, z, 0.75 + hash(k, ci, cj) * 0.7);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
    spots.forEach((s, kind) => {
      if (!s.length) return;
      const mesh = new THREE.InstancedMesh(this.trees[kind], this.matTree, s.length / 3);
      for (let i = 0; i < s.length; i += 3) {
        q.setFromAxisAngle(up, s[i] * 7);
        m.compose(P.set(s[i], g.height(s[i], s[i + 1]) - 0.15, s[i + 1]), q, S.setScalar(s[i + 2]));
        mesh.setMatrixAt(i / 3, m);
      }
      group.add(mesh);
    });

    // Each building belongs to the one chunk holding its first corner.
    const mine = buildings.filter((b) => Math.floor(b.pts[0].x / SIZE) === ci && Math.floor(b.pts[0].z / SIZE) === cj);
    if (mine.length) group.add(this.buildingMesh(mine));
    this.scene.add(group);
    return group;
  }

  buildingMesh(list) {
    const pos = [], col = [], c = new THREE.Color();
    const palette = [0xb9a48d, 0xa9775f, 0xd6cbb8, 0x8f9695, 0xc4b59c, 0x9c5f4d];
    const quad = (a, b, y0, y1, shade) => {
      pos.push(a.x, y0, a.z, b.x, y0, b.z, b.x, y1, b.z, a.x, y0, a.z, b.x, y1, b.z, a.x, y1, a.z);
      for (let i = 0; i < 6; i++) col.push(c.r * shade, c.g * shade, c.b * shade);
    };
    for (const b of list) {
      const tone = palette[Math.floor(hash(b.pts[0].x, b.pts[0].z) * palette.length)];
      c.set(tone);
      const hs = b.pts.map((p) => this.ground.height(p.x, p.z));
      const lo = Math.min(...hs) - 0.5, base = Math.max(...hs), top = base + b.height;
      b.pts.forEach((p, i) => {
        const p2 = b.pts[(i + 1) % b.pts.length];
        const floors = Math.min(30, Math.max(1, Math.round(b.height / 3.2))), h = b.height / floors;
        quad(p, p2, lo, base, 0.8);
        for (let f = 0; f < floors; f++) { // darker window band on every storey
          const y = base + f * h;
          quad(p, p2, y, y + h * 0.35, 1); quad(p, p2, y + h * 0.35, y + h * 0.75, 0.8); quad(p, p2, y + h * 0.75, y + h, 1);
        }
      });
      c.multiplyScalar(0.72);
      const flat = b.pts.map((p) => new THREE.Vector2(p.x, p.z));
      for (const t of THREE.ShapeUtils.triangulateShape(flat, [])) for (const i of t) { pos.push(flat[i].x, top, flat[i].y); col.push(c.r, c.g, c.b); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, this.matWall);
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
      if (gap(i, j) > VIEW + SIZE) { this.drop(g); this.chunks.delete(k); }
    }
  }

  /** Draw the recorded runner at distance d, just left of the centre line; null hides it. */
  placeGhost(d, time) {
    this.ghost.visible = d !== null;
    if (d === null) return;
    const r = this.route, k = Math.min(d, r.length - 1), p = r.at(k), q = r.at(k + 1), a = Math.atan2(q.x - p.x, q.z - p.z);
    const x = p.x + Math.cos(a) * 1.1, z = p.z - Math.sin(a) * 1.1, s = time * 8.6;
    this.ghost.position.set(x, this.ground.height(x, z) + 0.17 + Math.abs(Math.cos(s)) * 0.05, z);
    this.ghost.rotation.y = a;
    for (const l of this.ghost.userData.limbs) l.rotation.x = Math.sin(s) * 0.75 * l.userData.s;
  }

  render(d, speed, cadence, dt, budgetMs = 6) {
    if (!this.route) return;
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
    this.renderer.render(this.scene, this.camera);
  }
}
