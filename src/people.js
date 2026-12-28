// Draws a crowd. Every body part is one instanced mesh shared by everybody, so forty people cost about as much as two.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX = 48;
const merge = (...list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
const lathe = (pts, n = 12) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(7), n);
const limb = (l, radii) => lathe(radii.map((r, i) => [r, (-l * i) / (radii.length - 1)]).reverse(), 8);
const ball = (r, sx, sy, sz, x = 0, y = 0, z = 0, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);
const dome = (r, sx, sy, sz, y, z, down = 1.6) => new THREE.SphereGeometry(r, 14, 7, 0, 6.2832, 0, down).scale(sx, sy, sz).translate(0, y, z);
/** A straight tube from a to b. */
const tube = (a, b, r = 0.016) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  return new THREE.CylinderGeometry(r, r, d.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(...A.add(B).multiplyScalar(0.5));
};

const BB = [0, 0.29, 0.02], SEAT = [0, 0.93, -0.2], HEAD = [0, 0.86, 0.42], BARS = [0, 1.0, 0.47], CRANK = 0.17, WHEEL = 0.34, BASE = 0.52;

function partShapes() {
  const flat = (g, k = 0.76) => g.scale(1.1, 1, k);
  const wheel = merge(new THREE.TorusGeometry(WHEEL - 0.02, 0.019, 5, 26).rotateY(Math.PI / 2), ...[0, 1, 2, 3, 4].map((i) => new THREE.CylinderGeometry(0.003, 0.003, WHEEL * 1.9, 3).rotateX((i * Math.PI) / 5)));
  return {
    torsoM: flat(lathe([[0.14, -0.03], [0.142, 0.08], [0.148, 0.2], [0.168, 0.32], [0.182, 0.4], [0.172, 0.45], [0.1, 0.505], [0.05, 0.535]], 14)),
    torsoF: merge(flat(lathe([[0.15, -0.03], [0.132, 0.1], [0.126, 0.18], [0.148, 0.31], [0.162, 0.39], [0.154, 0.445], [0.09, 0.5], [0.046, 0.532]], 14)), ball(0.13, 1.02, 0.85, 0.6, 0, 0.31, 0.055, 12, 8)),
    belly: ball(0.15, 1.02, 1, 0.8, 0, 0.12, 0.018),
    hips: ball(0.158, 1.1, 0.72, 0.86, 0, -0.04, -0.01),
    neck: new THREE.CylinderGeometry(0.046, 0.055, 0.15, 10).translate(0, 0.57, 0.012),
    head: merge(ball(0.105, 0.84, 1.18, 0.96, 0, 0, 0, 14, 10), ball(0.018, 0.75, 1.2, 1, 0, -0.012, 0.102, 8, 6), ball(0.023, 0.45, 1.2, 0.8, 0.088, -0.004, -0.004, 8, 6), ball(0.023, 0.45, 1.2, 0.8, -0.088, -0.004, -0.004, 8, 6)),
    eyes: merge(ball(0.0095, 1.15, 0.9, 0.6, 0.034, 0.018, 0.093, 8, 6), ball(0.0095, 1.15, 0.9, 0.6, -0.034, 0.018, 0.093, 8, 6)),
    brows: merge(new THREE.BoxGeometry(0.034, 0.007, 0.01).translate(0.035, 0.041, 0.09), new THREE.BoxGeometry(0.034, 0.007, 0.01).translate(-0.035, 0.041, 0.09)),
    mouth: new THREE.BoxGeometry(0.04, 0.008, 0.008).translate(0, -0.058, 0.084),
    shades: new THREE.CylinderGeometry(0.094, 0.091, 0.034, 16, 1, true, -1.1, 2.2).translate(0, 0.016, 0.012),
    beard: ball(0.088, 0.88, 0.72, 0.9, 0, -0.062, 0.016),
    short: dome(0.109, 0.87, 1.14, 0.98, 0.018, -0.014, 1.62),
    bob: merge(dome(0.112, 0.88, 1.13, 1, 0.018, -0.014, 1.5), ball(0.108, 0.95, 1.05, 0.72, 0, -0.038, -0.045)),
    long: merge(dome(0.112, 0.88, 1.13, 1, 0.018, -0.014, 1.5), ball(0.1, 0.95, 1.75, 0.55, 0, -0.11, -0.068)),
    curly: merge(...[[0, 0.085, -0.02, 0.095], [0.066, 0.05, -0.02, 0.075], [-0.066, 0.05, -0.02, 0.075], [0, 0.03, -0.075, 0.085], [0.058, -0.012, -0.055, 0.062], [-0.058, -0.012, -0.055, 0.062], [0.035, 0.1, 0.035, 0.062], [-0.035, 0.1, 0.035, 0.062]].map(([x, y, z, r]) => ball(r, 1, 1, 1, x, y, z, 9, 7))),
    bun: ball(0.048, 1, 1, 1, 0, 0.085, -0.115, 10, 8),
    tail: ball(0.036, 0.9, 3, 0.9, 0, -0.1, 0, 9, 9),
    scarf: merge(new THREE.SphereGeometry(0.122, 18, 14, 0.62 + Math.PI / 2, 6.2832 - 1.24, 0, 2.6).scale(0.9, 1.16, 1).translate(0, 0.004, -0.008), new THREE.CylinderGeometry(0.075, 0.135, 0.15, 14).translate(0, -0.165, -0.01)),
    cap: merge(dome(0.115, 0.9, 1.04, 1.03, 0.024, -0.004, 1.42), new THREE.CylinderGeometry(0.076, 0.082, 0.008, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(0.2).translate(0, 0.034, 0.09)),
    helmet: merge(dome(0.13, 0.9, 1.02, 1.2, 0.03, -0.01, 1.5), new THREE.TorusGeometry(0.128, 0.008, 5, 18).rotateX(Math.PI / 2).scale(0.9, 1, 1.2).translate(0, 0.04, -0.01)),
    thigh: merge(limb(0.45, [0.088, 0.09, 0.08, 0.064, 0.053]), ball(0.053, 1, 1, 1, 0, -0.43, 0, 9, 7)),
    shin: limb(0.41, [0.05, 0.059, 0.054, 0.041, 0.033]),
    shorts: lathe([[0.112, -0.2], [0.106, -0.1], [0.098, 0.01]], 12),
    flare: lathe([[0.084, -0.45], [0.09, -0.25], [0.1, 0.01]], 12), cuff: lathe([[0.067, -0.375], [0.068, -0.2], [0.082, 0.01]], 12),
    patella: ball(0.083, 1, 1, 1),
    sock: limb(0.13, [0.043, 0.039, 0.037]).translate(0, -0.29, 0),
    shoe: new THREE.CapsuleGeometry(0.044, 0.17, 4, 10).rotateX(Math.PI / 2).scale(0.95, 0.95, 1).translate(0, -0.04, 0.055),
    sole: new THREE.CapsuleGeometry(0.047, 0.18, 4, 10).rotateX(Math.PI / 2).scale(1, 0.42, 1).translate(0, -0.066, 0.055),
    upper: merge(limb(0.3, [0.055, 0.052, 0.047, 0.04, 0.036]), ball(0.055, 1, 1, 1, 0, -0.006, 0, 9, 7)),
    sleeve: merge(lathe([[0.064, -0.17], [0.06, -0.08], [0.056, 0]], 9), ball(0.057, 1, 0.95, 1, 0, -0.004, 0, 9, 7)),
    fore: merge(limb(0.25, [0.037, 0.041, 0.036, 0.028, 0.024]), ball(0.037, 1, 1, 1, 0, 0, 0, 9, 7)),
    hand: ball(0.037, 0.8, 1.2, 1, 0, -0.28, 0, 9, 7),
    frame: merge(tube(BB, SEAT, 0.017), tube(BB, HEAD, 0.021), tube([0, 0.82, -0.16], HEAD, 0.017), ...[-0.05, 0.05].flatMap((x) => [tube(BB, [x, WHEEL, -BASE], 0.01), tube([0, 0.82, -0.16], [x, WHEEL, -BASE], 0.009), tube([x * 0.8, 0.74, 0.445], [x, WHEEL, BASE], 0.012)]), tube([0, 0.73, 0.447], HEAD, 0.022), tube([-0.045, 0.74, 0.445], [0.045, 0.74, 0.445], 0.015)),
    trim: merge(new THREE.CapsuleGeometry(0.05, 0.16, 4, 8).rotateX(Math.PI / 2).scale(1.15, 0.5, 1).translate(0, 0.945, -0.2), tube(HEAD, [0, 1, 0.47], 0.015), tube([-0.21, 1, 0.47], [0.21, 1, 0.47], 0.014), new THREE.CylinderGeometry(0.075, 0.075, 0.012, 14).rotateZ(Math.PI / 2).translate(0.05, BB[1], BB[2])),
    wheel, crank: merge(tube([0.07, 0, 0], [0.07, CRANK, 0], 0.01), tube([-0.07, 0, 0], [-0.07, -CRANK, 0], 0.01), new THREE.BoxGeometry(0.09, 0.016, 0.07).translate(0.115, CRANK, 0), new THREE.BoxGeometry(0.09, 0.016, 0.07).translate(-0.115, -CRANK, 0)),
    dogBody: merge(new THREE.CapsuleGeometry(0.115, 0.36, 6, 12).rotateX(Math.PI / 2).scale(0.9, 1.08, 1), ball(0.12, 0.92, 1.2, 1, 0, -0.012, 0.17), tube([0, 0.05, 0.24], [0, 0.22, 0.36], 0.066)),
    dogHead: merge(ball(0.088, 0.9, 0.95, 1.05), ball(0.045, 0.85, 0.8, 1.7, 0, -0.022, 0.1, 10, 8), ball(0.045, 0.4, 1.3, 0.75, 0.076, 0.004, -0.02, 8, 7), ball(0.045, 0.4, 1.3, 0.75, -0.076, 0.004, -0.02, 8, 7)),
    dogDark: merge(ball(0.017, 1, 1, 1, 0, -0.008, 0.176, 8, 6), ball(0.012, 1, 1, 1, 0.036, 0.026, 0.074, 6, 5), ball(0.012, 1, 1, 1, -0.036, 0.026, 0.074, 6, 5)),
    dogLeg: merge(limb(0.4, [0.05, 0.036, 0.026, 0.024]), ball(0.033, 0.9, 0.7, 1.3, 0, -0.4, 0.012, 8, 6)),
    dogTail: tube([0, 0, 0], [0, 0.2, -0.17], 0.018),
    lead: new THREE.CylinderGeometry(0.006, 0.006, 1, 4),
  };
}

/** Two-bone reach: angle of the first bone from straight down, and the bend between them. */
function reach(l1, l2, dy, dz) {
  const d = Math.min(Math.hypot(dy, dz), (l1 + l2) * 0.999), aim = Math.atan2(dz, -dy);
  return [aim, Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)), Math.PI - Math.acos((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2))];
}

export class People {
  constructor(scene) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); this.mat = mat;
    this.parts = {}; this.all = new THREE.Group(); scene.add(this.all);
    const twice = new Set(['thigh', 'shin', 'shorts', 'flare', 'cuff', 'patella', 'sock', 'shoe', 'sole', 'upper', 'sleeve', 'fore', 'hand', 'wheel']), few = new Set(['frame', 'trim', 'crank', 'dogBody', 'dogHead', 'dogDark', 'dogTail', 'lead']);
    for (const [name, geo] of Object.entries(partShapes())) {
      const m = new THREE.InstancedMesh(geo, mat, name === 'dogLeg' ? 64 : few.has(name) ? 16 : twice.has(name) ? MAX * 2 : MAX);
      m.setColorAt(0, new THREE.Color(1, 1, 1)); m.count = 0; m.frustumCulled = false; m.receiveShadow = true;
      m.castShadow = !['eyes', 'brows', 'mouth', 'shades', 'lead', 'sole', 'sock', 'dogDark'].includes(name);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.parts[name] = m; this.all.add(m);
    }
    const node = (parent, x = 0, y = 0, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.order = 'YXZ'; parent?.add(o); return o; };
    const root = node(), torso = node(root, 0, 0.95), head = node(torso, 0, 0.685, 0.03);
    this.rig = { root, torso, head, tail: node(head, 0, 0.055, -0.118), limbs: [1, -1].map((side) => {
      const hip = node(root, 0.088 * side, 0.93), knee = node(hip, 0, -0.43), shoulder = node(torso, 0.183 * side, 0.425), elbow = node(shoulder, 0, -0.29);
      return { side, hip, knee, ankle: node(knee, 0, -0.4), shoulder, elbow };
    }) };
    this.bike = { root: node(), }; Object.assign(this.bike, { front: node(this.bike.root, 0, WHEEL, BASE), rear: node(this.bike.root, 0, WHEEL, -BASE), crank: node(this.bike.root, ...BB) });
    this.hound = { root: node() }; const h = this.hound; h.body = node(h.root, 0, 0.5); h.head = node(h.body, 0, 0.26, 0.4); h.tail = node(h.body, 0, 0.06, -0.27); h.legs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => node(h.body, 0.07 * x, -0.06, 0.2 * z));
    this.m = new THREE.Matrix4(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
  }

  put(name, at, colour, wide = 1, deep = wide, tall = 1) {
    const mesh = this.parts[name], i = mesh.count; if (i >= mesh.instanceMatrix.count) return;
    this.m.copy(at.matrixWorld ?? at); if (wide !== 1 || deep !== 1 || tall !== 1) this.m.scale(this.s.set(wide, tall, deep));
    this.m.elements[13] += this.lift;
    mesh.setMatrixAt(i, this.m); mesh.setColorAt(i, this.c.setHex(colour)); mesh.count = i + 1;
  }

  clear() { for (const m of Object.values(this.parts)) m.count = 0; }

  /** spot(d, lane) gives { x, y, z, a } on the course. */
  draw(groups, spot, fewer = false) {
    this.clear();
    for (const g of groups) {
      if (g.off || (fewer && g.type === 'team')) continue;
      const leads = [];
      for (const p of g.people) {
        const s = spot(g.d - p.back * g.dir, (g.lane + p.side) * -g.dir), a = s.a + (g.dir < 0 ? Math.PI : 0);
        this.person(p, s, a, g.speed, g.dogs.length > 0);
        if (g.dogs.length) { const hand = new THREE.Vector3(0, -0.29, 0).applyMatrix4(this.rig.limbs[1].elbow.matrixWorld); hand.y += this.lift; leads.push(hand); }
      }
      g.dogs.forEach((dog, i) => { const s = spot(g.d + (0.75 + i * 0.5) * g.dir, (g.lane + 0.62 - i * 0.25) * -g.dir); this.dog(dog, s, s.a + (g.dir < 0 ? Math.PI : 0), g.speed, leads[0]); });
    }
    for (const m of Object.values(this.parts)) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  }

  person(p, at, heading, speed, leading) {
    const { root, torso, head, tail, limbs } = this.rig, f = p.phase, S = Math.sin(f), bike = p.kind === 'bike', walk = p.kind === 'walk';
    root.position.set(at.x, at.y, at.z); root.rotation.set(0, heading, 0); root.scale.setScalar(bike ? 0.94 + (p.tall - 0.9) * 0.4 : p.tall);
    torso.position.set(0, 0.95, 0); torso.rotation.set(walk ? 0.03 : 0.13, walk ? S * 0.05 : S * 0.09, 0); head.rotation.set(-torso.rotation.x * 0.8, -torso.rotation.y, 0);
    head.scale.setScalar(p.age === 'child' ? 1.22 : 1); tail.rotation.set(0.5 + Math.abs(Math.cos(f)) * (walk ? 0.05 : 0.3), 0, walk ? S * 0.08 : S * 0.35);
    for (const l of limbs) {
      const a = f + (l.side > 0 ? 0 : Math.PI), s = Math.sin(a), c = Math.cos(a), big = Math.min(1.15, 0.55 + speed * 0.14);
      l.hip.position.set(0.088 * l.side, 0.93, 0); l.shoulder.rotation.set(0, 0, 0.2 * l.side); l.elbow.rotation.set(0, 0, 0);
      if (walk) {
        l.hip.rotation.x = -0.05 - s * 0.4; l.knee.rotation.x = 0.06 + Math.max(0, c) * 0.85; l.ankle.rotation.x = -0.02 - Math.max(0, s) * 0.12;
        l.shoulder.rotation.x = 0.04 + s * 0.38; l.shoulder.rotation.z = 0.13 * l.side; l.elbow.rotation.x = -0.28 - Math.max(0, -s) * 0.25;
      } else if (!bike) {
        l.hip.rotation.x = -0.15 - s * 0.62 * big; l.knee.rotation.x = 0.25 + Math.max(0, c) * 1.35 * big; l.ankle.rotation.x = -0.1 + Math.max(0, -s) * 0.45;
        l.shoulder.rotation.x = 0.1 + s * 0.55 * big; l.elbow.rotation.x = -1.6; l.elbow.rotation.z = -0.28 * l.side;
      }
      if (leading && l.side < 0) { l.shoulder.rotation.x = -0.25 + s * 0.06; l.elbow.rotation.x = -0.75; }
    }
    if (bike) this.ride(p, at, heading, f);
    root.updateMatrixWorld(true);
    this.lift = 0;
    if (!bike) { // stand on the lower foot; runners leave the ground a little between steps
      const low = Math.min(...limbs.map((l) => l.ankle.matrixWorld.elements[13]));
      this.lift = at.y - low + 0.078 * p.tall + (walk ? 0 : Math.abs(Math.cos(f)) ** 3 * 0.05);
    }
    const b = p.broad, limbWide = 0.5 + b * 0.5, dark = 0x23282e;
    this.put(p.female && p.age !== 'child' ? 'torsoF' : 'torsoM', torso, p.top, b); if (b > 1.17) this.put('belly', torso, p.top, b);
    this.put('hips', torso, p.bottom, b * (p.female ? 1.04 : 0.98), b); this.put('neck', torso, p.skin);
    this.put('head', head, p.skin); this.put('mouth', head, 0x8f4a42);
    if (p.shades || bike) this.put('shades', head, 0x15181c); else { this.put('eyes', head, 0x1b1512); this.put('brows', head, p.hair); }
    if (p.beard) this.put('beard', head, p.hair);
    if (p.style === 'scarf') this.put('scarf', head, p.shoes);
    else if (p.style !== 'none') {
      const base = p.style === 'ponytail' || p.style === 'bun' || ((p.hat || bike) && p.style === 'curly') ? 'short' : p.style;
      this.put(base, head, p.hair);
      if (p.style === 'ponytail') this.put('tail', tail, p.hair);
      if (p.style === 'bun' && !bike) this.put('bun', head, p.hair);
    }
    if (bike) this.put('helmet', head, p.shoes); else if (p.hat) this.put('cap', head, p.hat);
    for (const l of limbs) {
      const bare = p.legs === 'shorts';
      this.put('thigh', l.hip, p.legs === 'tights' || bike ? p.bottom : p.skin, limbWide); this.put('shin', l.knee, p.legs === 'tights' ? p.bottom : p.skin, limbWide);
      if (p.legs === 'long' && !bike) { this.put('flare', l.hip, p.bottom, limbWide); this.put('cuff', l.knee, p.bottom, limbWide); this.put('patella', l.knee, p.bottom, limbWide); } else if (bare && !bike) this.put('shorts', l.hip, p.bottom, limbWide);
      this.put('sock', l.knee, p.sock); this.put('shoe', l.ankle, p.shoes === p.top ? 0xf0f0ec : p.shoes); this.put('sole', l.ankle, 0xf2f1ec);
      this.put('upper', l.shoulder, p.sleeves === 'long' ? p.top : p.skin, limbWide); if (p.sleeves !== 'none') this.put('sleeve', l.shoulder, p.top, limbWide);
      this.put('fore', l.elbow, p.sleeves === 'long' ? p.top : p.skin, limbWide); this.put('hand', l.elbow, bike ? dark : p.skin);
    }
  }

  ride(p, at, heading, f) {
    const { root, torso, head, limbs } = this.rig, b = this.bike, lean = 0.72, seatY = 0.98, back = -0.2;
    torso.position.set(0, seatY + 0.02, back); torso.rotation.set(lean, 0, 0); head.rotation.set(-lean * 0.82, 0, 0);
    for (const l of limbs) {
      const a = f + (l.side > 0 ? 0 : Math.PI);
      l.hip.position.set(0.088 * l.side, seatY, back);
      const [aim, open, bend] = reach(0.43, 0.4, BB[1] + CRANK * Math.cos(a) + 0.085 - seatY, BB[2] + CRANK * Math.sin(a) - 0.03 - back);
      l.hip.rotation.x = -(aim + open); l.knee.rotation.x = bend; l.ankle.rotation.x = aim + open - bend + 0.12;
      const sy = seatY + 0.02 + 0.445 * Math.cos(lean), sz = back + 0.445 * Math.sin(lean), [aimA, openA, bendA] = reach(0.29, 0.29, BARS[1] + 0.03 - sy, BARS[2] - sz);
      l.shoulder.rotation.set(-(aimA - openA) - lean, 0, 0.06 * l.side); l.elbow.rotation.x = -bendA;
    }
    b.root.position.copy(root.position); b.root.rotation.copy(root.rotation); b.root.scale.copy(root.scale);
    b.front.rotation.x = b.rear.rotation.x = f * 2.7; b.crank.rotation.x = f; b.root.updateMatrixWorld(true); this.lift = 0;
    this.put('frame', b.root, p.shoes); this.put('trim', b.root, 0x1b1e22); this.put('wheel', b.front, 0x24272b); this.put('wheel', b.rear, 0x24272b); this.put('crank', b.crank, 0x3a3f45);
  }

  dog(d, at, heading, speed, hand) {
    const { root, body, head, tail, legs } = this.hound, S = Math.sin(d.phase), fast = speed > 2;
    root.position.set(at.x, at.y, at.z); root.rotation.set(0, heading, 0); root.scale.setScalar(d.size);
    body.position.y = 0.5 + (fast ? Math.abs(S) * 0.03 : 0); body.rotation.x = fast ? S * 0.04 : 0; head.rotation.set(0.08 + S * 0.05, 0, 0); tail.rotation.set(0.1, 0, Math.sin(d.phase * 1.7) * 0.5);
    legs.forEach((l, i) => { l.rotation.x = Math.sin(d.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * (fast ? 0.62 : 0.4); });
    root.updateMatrixWorld(true); this.lift = 0;
    this.put('dogBody', body, d.coat); this.put('dogHead', head, d.coat); this.put('dogDark', head, 0x14110f); this.put('dogTail', tail, d.coat); for (const l of legs) this.put('dogLeg', l, d.coat);
    if (!hand) return;
    const neck = new THREE.Vector3(0, 0.17, 0.28).applyMatrix4(body.matrixWorld), v = neck.clone().sub(hand), len = v.length();
    this.put('lead', new THREE.Matrix4().compose(hand.clone().add(neck).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), new THREE.Vector3(1, len, 1)), 0xb8322b);
  }
}
