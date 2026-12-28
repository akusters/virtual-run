// The race around the course: arches, barriers, aid stations, marshals and people cheering.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './look.js';
import { Traffic } from './traffic.js';

const MILE = 1609.344, EDGE = 3.75;

function banner(lines, back, w = 1024, h = 160) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = back; g.fillRect(0, 0, w, h); g.fillStyle = 'rgb(255 255 255 / .16)'; g.fillRect(0, h - 14, w, 14);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((t, i) => { const big = i === lines.length - 1; g.font = `700 ${big ? h * 0.52 : h * 0.26}px "Barlow Condensed", sans-serif`; g.fillText(t, w / 2, lines.length === 1 ? h / 2 : big ? h * 0.62 : h * 0.2, w - 40); });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map;
}

const print = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map; };
const starsAndStripes = () => print(494, 260, (g) => {
  for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f6f5f0' : '#b22234'; g.fillRect(0, i * 20, 494, 20); }
  g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, 198, 140); g.fillStyle = '#fff';
  for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++) { const x = 16.5 + c * 33 + (r % 2) * 16.5, y = 14 + r * 14; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, R = k % 2 ? 3 : 8; g.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R); } g.fill(); }
});
const bunting = () => print(256, 256, (g) => { for (const [r, c] of [[190, '#b22234'], [96, '#f6f5f0'], [58, '#3c3b6e']]) { g.fillStyle = c; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); } });

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const barrier = () => mergeGeometries([box(2.2, 0.04, 0.04, 0, 1.05, 0), box(2.2, 0.04, 0.04, 0, 0.2, 0), ...Array.from({ length: 14 }, (_, i) => box(0.018, 0.85, 0.018, -1.08 + i * 0.166, 0.62, 0)), box(0.05, 0.05, 0.6, -0.85, 0.03, 0), box(0.05, 0.05, 0.6, 0.85, 0.03, 0)]);
const cone = () => mergeGeometries([new THREE.ConeGeometry(0.13, 0.6, 12).translate(0, 0.33, 0).toNonIndexed(), box(0.36, 0.04, 0.36, 0, 0.02, 0)]);

export class RaceDay {
  constructor(world, facts, { cold = false, name = '' } = {}) {
    this.world = world; this.facts = facts; this.people = []; this.group = new THREE.Group(); world.group.add(this.group);
    this.r = rng(name.length * 977 + 5); this.maker = new Traffic(world.route.length, name.length * 31 + 3, 0, { cold, festive: facts.festive, patriot: facts.flags });
    this.arches(name); this.barriers(); this.aid(); this.marshals(); this.crowd(); if (facts.flags) this.colours();
    this.people.sort((a, b) => a.d - b.d);
  }

  own(mesh) { mesh.userData.own = true; mesh.castShadow = true; this.group.add(mesh); return mesh; }
  solid(geo, color) { return this.own(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }))); }
  spot(d, left) { return this.world.spot(d, left); }

  /** Free to stand here: not on another stretch of the course, in a wall or in the water. */
  clear(d, left) {
    const w = this.world, s = this.spot(d, left);
    if (w.ground.distanceToRoute(s.x, s.z, 8) < EDGE - 0.75) return false;
    if (w.map?.buildings.some((b) => b.hit(s.x, s.z)) || (w.map?.water ?? w.rivers).some((b) => b.hit(s.x, s.z))) return false;
    const t = w.terrain?.at(s.x, s.z); return !(t && t.shore === t.shore && w.ground.height(s.x, s.z) < t.shore + 0.2);
  }

  arches(name) {
    const r = this.world.route, a = r.at(0), b = r.at(r.length - 0.1), together = Math.hypot(a.x - b.x, a.z - b.z) < 45;
    const arch = (d, words, colour) => {
      const s = this.spot(d, 0), g = new THREE.Group(), tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-4.1, -0.3], [-4.05, 2.6], [-3.5, 3.9], [-2.2, 4.35], [2.2, 4.35], [3.5, 3.9], [4.05, 2.6], [4.1, -0.3]].map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'catmullrom', 0.35), 48, 0.5, 14);
      const body = new THREE.Mesh(tube, new THREE.MeshLambertMaterial({ color: colour })); body.castShadow = body.userData.own = true; g.add(body);
      const map = banner([name.toUpperCase(), words], `#${new THREE.Color(colour).multiplyScalar(0.75).getHexString()}`, 1024, 190);
      for (const side of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.04), new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3 })); p.position.set(0, 4.42, 0.56 * side); if (side < 0) p.rotation.y = Math.PI; p.userData.own = true; g.add(p); }
      const low = Math.min(this.world.ground.height(this.spot(d, 4).x, this.spot(d, 4).z), this.world.ground.height(this.spot(d, -4).x, this.spot(d, -4).z));
      g.position.set(s.x, Math.max(low, s.y - 1), s.z); g.rotation.y = s.a; this.group.add(g);
      const line = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.35).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xf4f4f0, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 })); line.position.set(s.x, s.y + 0.04, s.z); line.rotation.y = s.a; line.userData.own = true; line.receiveShadow = true; this.group.add(line);
    };
    if (!together) arch(30, 'START', 0x2d7f5e); else if (Math.hypot(r.at(30).x - b.x, r.at(30).z - b.z) > 22) arch(30, 'START', 0x2d7f5e);
    arch(r.length - 0.6, 'FINISH', 0xb8392a);
  }

  scatter(geo, color, spots) {
    if (!spots.length) return;
    const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color }), spots.length), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4();
    spots.forEach((s, i) => m.setMatrixAt(i, M.compose(new THREE.Vector3(s.x, s.y, s.z), q.setFromAxisAngle(up, s.a), one)));
    m.castShadow = true; m.computeBoundingSphere(); this.own(m);
  }

  barriers() {
    const L = this.world.route.length, spots = [], along = 24 + this.facts.crowd * 14;
    for (const [from, to] of [[2, along * 0.7], [L - along, L - 1]]) for (let d = from; d < to; d += 2.3) for (const side of [-1, 1]) if (this.clear(d, side * EDGE)) { const s = this.spot(d, side * EDGE); spots.push({ ...s, a: s.a + Math.PI / 2 }); }
    this.scatter(barrier(), 0x9da5ab, spots);
  }

  person(kind, d, left, over = {}) {
    const s = this.spot(d, left), p = this.maker.person(over.sport ? 'run' : 'walk', over); p.kind = kind; p.both = this.r() < 0.4;
    // Everyone faces the road, turned a little towards the runners coming.
    this.people.push({ d, p, speed: 0, at: { ...s, a: s.a + (left > 0 ? -1 : 1) * (Math.PI / 2 + 0.45 + (this.r() - 0.5) * 0.5) } });
  }

  aid() {
    const { water } = this.facts, r = this.world.route, done = [], tables = [], cups = [];
    for (const at of water) {
      const d = at === 'finish' ? r.length - 26 : at * MILE + 12; if (d > r.length - 20) continue;
      const here = r.at(d); if (done.some((q) => Math.hypot(q.x - here.x, q.z - here.z) < 90)) continue; // the same tables serve both directions
      const side = [-1, 1].find((k) => [-2, 2, 6].every((o) => this.clear(d + o, k * 4.3))); if (!side) continue;
      done.push(here); (this.stations ??= []).push(d);
      for (const o of [0, 2.1, 4.2]) {
        const s = this.spot(d + o, side * 4.4); tables.push({ ...s, a: s.a + Math.PI / 2 });
        for (let i = 0; i < 22; i++) { const c = this.spot(d + o - 0.85 + (i % 8) * 0.24, side * (4.2 + Math.floor(i / 8) * 0.17)); cups.push({ ...c, y: s.y + 0.8 }); }
        this.person('serve', d + o + 0.4 * (o - 2), side * (o === 2.1 ? 5.25 : 3.55), { cup: true, top: 0x2f8fd0, age: 'adult', sleeves: 'short', hat: this.r() < 0.5 ? 0x2f8fd0 : null, festive: false });
      }
      const s = this.spot(d - 3, side * 4.6), flag = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.95), new THREE.MeshLambertMaterial({ map: banner(['WATER'], '#1f6fa8', 512, 256), side: THREE.DoubleSide }));
      flag.position.set(s.x, s.y + 2.2, s.z); flag.rotation.y = s.a + Math.PI; this.own(flag);
      for (const x of [-0.9, 0.9]) { const p = this.solid(new THREE.CylinderGeometry(0.03, 0.03, 2.7, 6), 0xd8dadb); p.position.set(s.x + Math.cos(s.a) * x, s.y + 1.35, s.z - Math.sin(s.a) * x); }
    }
    const table = mergeGeometries([box(1.9, 0.05, 0.76, 0, 0.78, 0), box(1.92, 0.5, 0.02, 0, 0.55, 0.385), box(1.92, 0.5, 0.02, 0, 0.55, -0.385), box(0.04, 0.76, 0.7, -0.85, 0.38, 0), box(0.04, 0.76, 0.7, 0.85, 0.38, 0)]);
    this.scatter(table, 0xe9ecee, tables); this.scatter(new THREE.CylinderGeometry(0.036, 0.027, 0.1, 8).translate(0, 0.05, 0), 0xffffff, cups);
  }

  /** Someone in a bright vest and a few cones wherever the course turns sharply. */
  marshals() {
    const r = this.world.route, cones = [], posts = [];
    for (let d = 60; d < r.length - 60 && posts.length < 26; d += 10) {
      const a = r.at(d - 14), b = r.at(d), c = r.at(d + 14), turn = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z), by = Math.atan2(Math.sin(turn), Math.cos(turn));
      if (Math.abs(by) < 0.95 || posts.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < 60)) continue;
      posts.push(b); const out = by > 0 ? -1 : 1; // stand on the outside of the bend
      if (this.clear(d, out * 4.1)) this.person('point', d, out * 4.1, { age: 'adult', top: 0xc8f000, sleeves: 'short', shades: this.r() < 0.4, festive: false });
      for (const o of [-9, -6, -3, 3, 6, 9]) if (this.clear(d + o, out * 3.15) || Math.abs(o) < 7) cones.push(this.spot(d + o, out * 3.05));
    }
    this.scatter(cone(), 0xf26a1b, cones);
  }

  crowd() {
    const { crowd, cheer = [] } = this.facts, L = this.world.route.length, stand = (from, to, gap, rows) => {
      for (let d = from; d < to; d += gap * (0.6 + this.r() * 0.8)) for (const side of [-1, 1]) for (let k = 0; k < rows; k++) {
        const left = side * (EDGE + 0.55 + k * 0.75 + this.r() * 0.2), at = d + this.r() * gap * 0.5; if (this.r() < 0.18 || at > L - 1 || !this.clear(at, left)) continue;
        const roll = this.r(); this.person(roll < 0.42 ? 'clap' : roll < 0.7 ? 'cheer' : 'stand', at, left, { age: this.r() < 0.1 ? 'child' : undefined, flag: this.facts.flags && this.r() < 0.35 });
      }
    };
    const early = this.facts.start ?? crowd; stand(3, 20 + early * 14, 1.9 - early * 0.25, early); stand(L - 34 - crowd * 26, L - 1, 1.7 - crowd * 0.25, crowd);
    for (const m of cheer) stand(m * MILE - 15, m * MILE + 15, 1.6, 1);
    const every = [0, 1500, 700, 130][crowd];
    for (let d = every; d < L - 150; d += every * (0.7 + this.r() * 0.6)) stand(d, d + 5 + crowd * 7, 2.1, 1);
  }

  /** Flags on poles and bunting at both ends, for the Fourth of July. */
  colours() {
    const L = this.world.route.length, map = starsAndStripes(), poles = [], cloth = [], swag = [];
    for (const [from, to] of [[8, 84], [L - 80, L - 6]]) for (let d = from; d < to; d += 13) for (const side of [-1, 1]) {
      if (!this.clear(d, side * 4.35)) continue; const s = this.spot(d, side * 4.35); poles.push(s); cloth.push({ ...s, a: s.a + Math.PI });
    }
    for (const [from, to] of [[2, 40], [L - 44, L - 1]]) for (let d = from; d < to; d += 2.3) for (const side of [-1, 1]) if (this.clear(d, side * EDGE)) { const s = this.spot(d, side * (EDGE - 0.07)); swag.push({ ...s, a: s.a - side * Math.PI / 2 }); }
    this.scatter(new THREE.CylinderGeometry(0.03, 0.04, 5.2, 8).translate(0, 2.6, 0), 0xe4e6e8, poles);
    const flag = new THREE.PlaneGeometry(1.9, 1, 10, 1).translate(0.97, 4.6, 0), p = flag.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 4) * 0.09); flag.computeVertexNormals();
    this.printed(flag, map, cloth); this.printed(new THREE.CircleGeometry(1.05, 20, Math.PI, Math.PI).scale(1, 0.62, 1).translate(0, 1.06, 0), bunting(), swag);
  }

  printed(geo, map, spots) {
    if (!spots.length) return;
    const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, transparent: false }), spots.length), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4();
    spots.forEach((s, i) => m.setMatrixAt(i, M.compose(new THREE.Vector3(s.x, s.y, s.z), q.setFromAxisAngle(up, s.a), one))); m.computeBoundingSphere(); this.own(m);
  }

  /** People within sight of distance d. */
  near(d, dt, most = 44) {
    this.time = (this.time ?? 0) + dt; const list = [], r = this.world.route, me = r.at(d);
    for (const e of this.people) {
      const gap = Math.hypot(e.at.x - me.x, e.at.z - me.z); if (gap > 150) continue;
      e.p.phase += dt * (e.p.kind === 'clap' ? 6 : 5); e.gap = gap; list.push(e);
    }
    list.sort((a, b) => a.gap - b.gap); this.loud = list.reduce((s, e) => s + (e.p.kind === 'clap' || e.p.kind === 'cheer' ? 1 / (1 + (e.gap / 9) ** 2) : 0), 0);
    return list.slice(0, most);
  }
}
