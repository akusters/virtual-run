// Poses the crowd. Bodies come from bodies.js; bikes, dogs and small kit are simple instanced shapes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Bodies } from './bodies.js';

const MAX = 24;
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
  const wheel = merge(new THREE.TorusGeometry(WHEEL - 0.02, 0.019, 5, 26).rotateY(Math.PI / 2), ...[0, 1, 2, 3, 4].map((i) => new THREE.CylinderGeometry(0.003, 0.003, WHEEL * 1.9, 3).rotateX((i * Math.PI) / 5)));
  return {
    helmet: merge(dome(0.13, 0.9, 1.02, 1.2, 0.03, -0.01, 1.5), new THREE.TorusGeometry(0.128, 0.008, 5, 18).rotateX(Math.PI / 2).scale(0.9, 1, 1.2).translate(0, 0.04, -0.01)),
    frame: merge(tube(BB, SEAT, 0.017), tube(BB, HEAD, 0.021), tube([0, 0.82, -0.16], HEAD, 0.017), ...[-0.05, 0.05].flatMap((x) => [tube(BB, [x, WHEEL, -BASE], 0.01), tube([0, 0.82, -0.16], [x, WHEEL, -BASE], 0.009), tube([x * 0.8, 0.74, 0.445], [x, WHEEL, BASE], 0.012)]), tube([0, 0.73, 0.447], HEAD, 0.022), tube([-0.045, 0.74, 0.445], [0.045, 0.74, 0.445], 0.015)),
    trim: merge(new THREE.CapsuleGeometry(0.05, 0.16, 4, 8).rotateX(Math.PI / 2).scale(1.15, 0.5, 1).translate(0, 0.945, -0.2), tube(HEAD, [0, 1, 0.47], 0.015), tube([-0.21, 1, 0.47], [0.21, 1, 0.47], 0.014), new THREE.CylinderGeometry(0.075, 0.075, 0.012, 14).rotateZ(Math.PI / 2).translate(0.05, BB[1], BB[2])),
    dogBody: merge(new THREE.CapsuleGeometry(0.115, 0.36, 6, 12).rotateX(Math.PI / 2).scale(0.9, 1.08, 1), ball(0.12, 0.92, 1.2, 1, 0, -0.012, 0.17), tube([0, 0.05, 0.24], [0, 0.22, 0.36], 0.066)),
    dogHead: merge(ball(0.088, 0.9, 0.95, 1.05), ball(0.045, 0.85, 0.8, 1.7, 0, -0.022, 0.1, 10, 8), ball(0.045, 0.4, 1.3, 0.75, 0.076, 0.004, -0.02, 8, 7), ball(0.045, 0.4, 1.3, 0.75, -0.076, 0.004, -0.02, 8, 7)),
    dogDark: merge(ball(0.017, 1, 1, 1, 0, -0.008, 0.176, 8, 6), ball(0.012, 1, 1, 1, 0.036, 0.026, 0.074, 6, 5), ball(0.012, 1, 1, 1, -0.036, 0.026, 0.074, 6, 5)),
    dogLeg: merge(limb(0.4, [0.05, 0.036, 0.026, 0.024]), ball(0.033, 0.9, 0.7, 1.3, 0, -0.4, 0.012, 8, 6)),
    dogTail: tube([0, 0, 0], [0, 0.2, -0.17], 0.018),
    lead: new THREE.CylinderGeometry(0.006, 0.006, 1, 4),
    wheel, crank: merge(tube([0.07, 0, 0], [0.07, CRANK, 0], 0.01), tube([-0.07, 0, 0], [-0.07, -CRANK, 0], 0.01), new THREE.BoxGeometry(0.09, 0.016, 0.07).translate(0.115, CRANK, 0), new THREE.BoxGeometry(0.09, 0.016, 0.07).translate(-0.115, -CRANK, 0)),
    phone: new THREE.BoxGeometry(0.014, 0.15, 0.08), strap: new THREE.CylinderGeometry(0.052, 0.049, 0.05, 14, 1, true), watch: merge(new THREE.CylinderGeometry(0.033, 0.033, 0.02, 14, 1, true), new THREE.CylinderGeometry(0.021, 0.021, 0.012, 14).rotateZ(Math.PI / 2).translate(0.034, 0, 0)),
    stick: handFlag(),
    cup: new THREE.CylinderGeometry(0.036, 0.026, 0.095, 12),
  };
}

/** A small flag on a stick: striped cloth with a blue corner, coloured by its points. */
function handFlag() {
  const paint = (g, r, gr, b) => { const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [r, gr, b]).flat(), 3)); return g; };
  const W = 0.3, H = 0.17, stripe = H / 7, cloth = (w, h, x, y, z) => new THREE.BoxGeometry(0.004, h, w).translate(z, y, x).toNonIndexed();
  return mergeGeometries([paint(new THREE.CylinderGeometry(0.005, 0.005, 0.5, 6).translate(0, 0.17, 0).toNonIndexed(), 0.5, 0.36, 0.2), ...Array.from({ length: 7 }, (_, i) => paint(cloth(W, stripe, W / 2, 0.42 - (i + 0.5) * stripe, 0), ...(i % 2 ? [0.9, 0.9, 0.87] : [0.5, 0.02, 0.04]))), paint(cloth(W * 0.42, stripe * 4, W * 0.21, 0.42 - stripe * 2, 0).scale(1.6, 1, 1), 0.04, 0.05, 0.2)]);
}

/** Two-bone reach: angle of the first bone from straight down, and the bend between them. */
function reach(l1, l2, dy, dz) {
  const d = Math.min(Math.hypot(dy, dz), (l1 + l2) * 0.999), aim = Math.atan2(dz, -dy);
  return [aim, Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)), Math.PI - Math.acos((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2))];
}

/** How far each eye sits from the middle of the face. */
function eyeX(f) {
  const { position: P, aR } = f.geo.attributes; let sum = 0, n = 0;
  for (let i = 0; i < aR.count; i++) if (aR.array[i] === 5) { sum += Math.abs(P.array[i * 3]); n++; }
  return sum / n;
}

const TALL = 1.77; // metres for a person whose `tall` is 1
const BY_AGE = { child: ['c0', 'c1'], teen: ['m0', 'm1', 'm2', 'f0', 'f1', 'f2'], adult: ['m0', 'm1', 'm2', 'm3', 'm5', 'f0', 'f1', 'f2', 'f3', 'f5', 'f6'], older: ['m4', 'm5', 'm3', 'f4', 'f5'] };
const light = (c) => c.r * 0.3 + c.g * 0.6 + c.b * 0.1;

export class People {
  constructor(scene) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.parts = {}; this.all = new THREE.Group(); scene.add(this.all); this.bodies = new Bodies(this.all);
    for (const [name, geo] of Object.entries(partShapes())) {
      const m = new THREE.InstancedMesh(geo, geo.attributes.color ? (this.dyed ??= new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })) : mat, name === 'dogLeg' ? MAX * 4 : name === 'wheel' ? MAX * 2 : MAX);
      m.setColorAt(0, new THREE.Color(1, 1, 1)); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = !['lead', 'dogDark', 'strap', 'watch'].includes(name);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.parts[name] = m; this.all.add(m);
    }
    const node = (parent, x = 0, y = 0, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.order = 'YXZ'; parent?.add(o); return o; };
    const root = node(), pelvis = node(root), torso = node(pelvis), head = node(torso);
    this.rig = { root, pelvis, torso, head, tail: node(head), limbs: [1, -1].map((side) => {
      const hip = node(root), knee = node(hip), shoulder = node(torso), elbow = node(shoulder);
      return { side, hip, knee, ankle: node(knee), shoulder, elbow };
    }) };
    const { limbs: [l, r] } = this.rig;
    this.order = [pelvis, torso, head, this.rig.tail, l.hip, l.knee, l.ankle, l.shoulder, l.elbow, r.hip, r.knee, r.ankle, r.shoulder, r.elbow];
    this.rests = ['waist', 'waist', 'head', 'tail', 'hip.L', 'knee.L', 'ankle.L', 'shoulder.L', 'elbow.L', 'hip.R', 'knee.R', 'ankle.R', 'shoulder.R', 'elbow.R'];
    this.out = this.order.map(() => new THREE.Matrix4());
    this.bike = { root: node(), }; Object.assign(this.bike, { front: node(this.bike.root, 0, WHEEL, BASE), rear: node(this.bike.root, 0, WHEEL, -BASE), crank: node(this.bike.root, ...BB) });
    this.hound = { root: node() }; const h = this.hound; h.body = node(h.root, 0, 0.5); h.head = node(h.body, 0, 0.26, 0.4); h.tail = node(h.body, 0, 0.06, -0.27); h.legs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => node(h.body, 0.07 * x, -0.06, 0.2 * z));
    this.m = new THREE.Matrix4(); this.n = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.c = new THREE.Color();
  }

  put(name, at, colour, x = 0, y = 0, z = 0) {
    const mesh = this.parts[name], i = mesh.count; if (i >= mesh.instanceMatrix.count) return;
    this.m.copy(at.matrixWorld ?? at); if (x || y || z) this.m.multiply(this.n.makeTranslation(x, y, z));
    this.m.elements[13] += this.lift;
    mesh.setMatrixAt(i, this.m); mesh.setColorAt(i, this.c.setHex(colour)); mesh.count = i + 1;
  }

  /** `spot(d, lane)` gives { x, y, z, a } on the course; `extras` are people placed by hand: { p, at, speed }. `seen(at)` skips anyone out of sight. */
  draw(groups, spot, fewer = false, extras = [], seen = () => true) {
    for (const m of Object.values(this.parts)) m.count = 0;
    this.bodies.clear(); this.close = 0; // only so many in full detail at once
    if (this.bodies.loaded) for (const e of extras) if (seen(e.at)) this.person(e.p, e.at, e.at.a, e.speed ?? 0, false);
    for (const g of groups) {
      if (g.off || (fewer && g.type === 'team')) continue;
      const leads = [];
      for (const p of g.people) {
        const s = spot(g.d - p.back * g.dir, (g.lane + p.side) * -g.dir), a = s.a + (g.dir < 0 ? Math.PI : 0);
        if (!this.bodies.loaded || !seen(s)) continue;
        this.person(p, s, a, g.speed, g.dogs.length > 0);
        if (g.dogs.length) { const hand = new THREE.Vector3(0, -0.31, 0).applyMatrix4(this.rig.limbs[1].elbow.matrixWorld); hand.y += this.lift; leads.push(hand); }
      }
      g.dogs.forEach((dog, i) => { const s = spot(g.d + (0.75 + i * 0.5) * g.dir, (g.lane + 0.62 - i * 0.25) * -g.dir); if (seen(s)) this.dog(dog, s, s.a + (g.dir < 0 ? Math.PI : 0), g.speed, leads[0]); });
    }
    this.bodies.finish();
    for (const m of Object.values(this.parts)) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  }

  /** The body shape nearest to this person's sex, age and skin, and the clothes in the order the shader reads them. */
  fit(p) {
    const { folk } = this.bodies, want = new THREE.Color(p.skin), L = light(want);
    const list = p.folk ? [folk[p.folk]] : BY_AGE[p.age].map((n) => folk[n]).filter((f) => f.female === p.female);
    const near = list.map((f) => [Math.abs(Math.log(light(f.tone) / L)), f]).sort((a, b) => a[0] - b[0]), close = near.filter(([q]) => q < near[0][0] + 0.45);
    const f = close[Math.floor(p.phase * 97) % close.length][1], J = f.joints, at = (n) => J[n];
    const rgb = (hex) => { this.c.setHex(hex); return [this.c.r, this.c.g, this.c.b]; }, tint = ['r', 'g', 'b'].map((k) => (p.folk ? 1 : Math.min(1.7, Math.max(0.3, want[k] / f.tone[k])) ** 0.8));
    const eye = at('eye'), older = p.hat && p.style !== 'scarf';
    const waist = [0, J['hip.L'][1] + 0.06, J['hip.L'][2]], size = f.top - eye[1];
    p.fit = { f, waist, wear: [
      ...rgb(p.top), { none: 0, short: 0.36, long: 1.03 }[p.sleeves], ...rgb(p.kind === 'bike' && p.legs === 'long' ? 0x1d2129 : p.bottom), p.legs === 'shorts' || p.kind === 'bike' ? (p.kind === 'bike' ? 0.42 : f.female ? 0.26 : 0.36) : p.legs === 'tights' ? 0.9 : 0.97,
      ...rgb(p.shoes === p.top ? 0xf0f0ec : p.shoes), p.kind === 'bike' || p.legs === 'tights' ? 0 : p.legs === 'long' ? 0.022 : 0.02,
      ...rgb(p.hair), p.style === 'none' || p.style === 'scarf' ? 0 : 1, ...rgb(p.sock), p.sockTop ?? 0.88,
      ...rgb(p.hat ?? 0), older && p.kind !== 'bike' ? p.backwards ? -1 : 1 : 0, ...tint, p.shades || p.kind === 'bike' ? 1 : 0,
      ...rgb(p.shoes), p.style === 'scarf' ? 1 : 0, ...rgb(p.sole ?? 0xe6e6e0), (p.bib ?? 0) + (p.usa ? 100 : 0),
      p.beard ? 0.8 : 0, p.calf ? 1 : 0, 0, Math.abs(f.eyeX ??= eyeX(f)),
      eye[1], eye[2], at('neckline')[1], older || p.kind === 'bike' ? size : 0,
      at('shoulder.L')[0], at('shoulder.L')[1], at('hip.L')[1], at('head')[2] + 0.02,
    ] };
    return p.fit;
  }

  person(p, at, heading, speed, leading) {
    const { f: body, waist, wear } = p.fit ?? this.fit(p), J = body.joints, { root, pelvis, torso, head, tail, limbs } = this.rig, f = p.phase, S = Math.sin(f);
    const bike = p.kind === 'bike', walk = p.kind === 'walk', still = !bike && !walk && p.kind !== 'run', slim = 1 + (p.broad - 1) * 0.35;
    const k = ((bike ? 0.94 + (p.tall - 0.9) * 0.4 : p.tall) * TALL) / body.top;
    const from = (o, a, b) => o.position.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    root.position.set(at.x, at.y, at.z); root.rotation.set(0, heading, 0); root.scale.set(k * slim, k, k * slim);
    from(pelvis, waist, [0, 0, 0]); pelvis.rotation.set(0, 0, 0); torso.position.set(0, 0, 0); from(head, J.head, waist); from(tail, J.tail, J.head);
    for (const l of limbs) {
      const s = l.side > 0 ? '.L' : '.R'; from(l.hip, J[`hip${s}`], [0, 0, 0]); from(l.knee, J[`knee${s}`], J[`hip${s}`]); from(l.ankle, J[`ankle${s}`], J[`knee${s}`]); from(l.shoulder, J[`shoulder${s}`], waist); from(l.elbow, J[`elbow${s}`], J[`shoulder${s}`]);
      for (const o of [l.hip, l.knee, l.ankle, l.shoulder, l.elbow]) o.rotation.set(0, 0, 0);
    }
    if (still) this.idle(p, f);
    else {
      const big = Math.min(1.15, 0.55 + speed * 0.14);
      torso.rotation.set(walk ? 0.03 : 0.12, walk ? S * 0.06 : S * 0.12, 0); pelvis.rotation.set(0, walk ? -S * 0.05 : -S * 0.08, Math.cos(f) * (walk ? 0.02 : 0.035));
      head.rotation.set(-torso.rotation.x * 0.7, -torso.rotation.y - pelvis.rotation.y, 0); tail.rotation.set(-0.25 - Math.abs(Math.cos(f)) * (walk ? 0.04 : 0.28), 0, walk ? S * 0.08 : S * 0.3);
      for (const l of limbs) {
        const a = f + (l.side > 0 ? 0 : Math.PI), s = Math.sin(a), c = Math.cos(a);
        l.shoulder.rotation.set(0, 0, 0.16 * l.side);
        if (walk) {
          l.hip.rotation.x = -0.05 - s * 0.4; l.knee.rotation.x = 0.06 + Math.max(0, c) * 0.85; l.ankle.rotation.x = -0.02 - Math.max(0, s) * 0.12;
          l.shoulder.rotation.x = 0.04 + s * 0.38; l.shoulder.rotation.z = 0.12 * l.side; l.elbow.rotation.x = -0.28 - Math.max(0, -s) * 0.25;
        } else if (!bike) {
          l.hip.rotation.x = -0.15 - s * 0.62 * big; l.knee.rotation.x = 0.25 + Math.max(0, c) * 1.35 * big; l.ankle.rotation.x = -0.1 + Math.max(0, -s) * 0.45;
          l.shoulder.rotation.x = 0.12 + s * 0.55 * big; l.elbow.rotation.x = -1.5 + s * 0.18; l.elbow.rotation.z = -0.3 * l.side;
        }
        if (leading && l.side < 0) { l.shoulder.rotation.x = -0.25 + s * 0.06; l.elbow.rotation.x = -0.75; }
      }
    }
    if (bike) this.ride(p, k, f, J, waist);
    root.updateMatrixWorld(true);
    this.lift = 0;
    if (!bike) { // whatever part of either shoe is lowest rests on the ground; runners leave it a little between steps
      let low = Infinity; for (const l of limbs) for (const z of [-0.07, 0.15]) low = Math.min(low, this.v.set(0, -J['ankle.L'][1], z).applyMatrix4(l.ankle.matrixWorld).y);
      this.lift = at.y - low + (walk || still ? 0 : Math.abs(Math.cos(f)) ** 3 * 0.05);
    }
    this.order.forEach((o, i) => { const r = this.rests[i] === 'waist' ? waist : J[this.rests[i]], m = this.out[i].copy(o.matrixWorld).multiply(this.n.makeTranslation(-r[0], -r[1], -r[2])); m.elements[13] += this.lift; });
    const far = this.eye ? this.close >= 10 || Math.hypot(at.x - this.eye.x, at.z - this.eye.z) > 10 : p.far; if (!far) this.close++;
    this.bodies.add(body, this.out, wear, far);
    if (bike) this.put('helmet', head, p.shoes, 0, J.eye[1] - J.head[1] + 0.005, J.eye[2] - J.head[2] - 0.085);
    if (p.phone) {
      const [l, r] = limbs; this.put('strap', r.shoulder, 0x15171b, 0, -0.13); this.put('phone', r.shoulder, 0x2a2e34, -0.056, -0.15, 0);
      this.put('watch', l.elbow, 0x23272c, 0, J['wrist.L'][1] - J['elbow.L'][1] + 0.03);
    }
    if (p.flag) this.put('stick', limbs[1].elbow, 0xffffff, 0, J['wrist.R'][1] - J['elbow.R'][1] - 0.06, 0.02);
    if (p.cup) this.put('cup', limbs[1].elbow, 0xf4f4f0, 0, J['wrist.R'][1] - J['elbow.R'][1] - 0.08, 0.035);
  }

  /** Standing people: watching, clapping, cheering with an arm up, or holding out a cup. */
  idle(p, f) {
    const { torso, pelvis, head, tail, limbs } = this.rig, sway = Math.sin(f * 0.35 + p.tall * 40);
    pelvis.rotation.z = sway * 0.02; torso.rotation.set(0.02, sway * 0.05, -sway * 0.02); head.rotation.set(0.03, sway * 0.12 + (p.gaze ?? 0), 0); tail.rotation.set(-0.15, 0, sway * 0.05);
    for (const l of limbs) {
      l.hip.rotation.set(-0.02, 0.12 * l.side, 0.05 * l.side); l.knee.rotation.x = 0.04;
      l.shoulder.rotation.set(0.05, 0, 0.13 * l.side); l.elbow.rotation.x = -0.25;
      if (p.kind === 'clap') { const o = 0.18 + 0.2 * Math.abs(Math.sin(f * 1.6)); l.shoulder.rotation.set(-0.75, 0, 0.12 * l.side); l.elbow.rotation.set(-1.25, 0, 0); l.shoulder.rotation.y = l.side * (o - 0.62); }
      if (p.kind === 'cheer' && (l.side < 0 || p.both)) { l.shoulder.rotation.set(-2.75 + Math.sin(f * 1.1) * 0.12, 0, 0.18 * l.side); l.elbow.rotation.set(-0.35 - 0.25 * Math.sin(f * 1.1 + l.side), 0, 0); }
      if (p.kind === 'serve') { if (l.side < 0) { l.shoulder.rotation.set(-1.15, 0, 0.1 * l.side); l.elbow.rotation.x = -0.35 + sway * 0.06; } }
    }
  }

  ride(p, k, f, J, waist) {
    const { root, pelvis, torso, head, tail, limbs } = this.rig, b = this.bike, big = root.scale.x, seat = J['hip.L'][1], lean = 0.62;
    b.root.position.copy(root.position); b.root.rotation.copy(root.rotation); b.root.scale.setScalar(k);
    const hipY = 1.0, back = -0.2, drop = seat - hipY; // the body is lowered onto the saddle
    pelvis.position.y = waist[1] - drop; pelvis.position.z = back; pelvis.rotation.set(lean * 0.45, 0, 0); torso.rotation.set(lean * 0.55, 0, 0); head.rotation.set(-lean * 0.85, 0, 0); tail.rotation.set(0, 0, 0);
    const thigh = J['hip.L'][1] - J['knee.L'][1], shin = J['knee.L'][1] - J['ankle.L'][1], upper = J['shoulder.L'][1] - J['elbow.L'][1], fore = J['elbow.L'][1] - J['wrist.L'][1] + 0.05;
    const up = J['shoulder.L'][1] - waist[1], fwd = J['shoulder.L'][2] - waist[2], sy = pelvis.position.y + up * Math.cos(lean) - fwd * Math.sin(lean), sz = back + up * Math.sin(lean) + fwd * Math.cos(lean);
    for (const l of limbs) {
      const a = f + (l.side > 0 ? 0 : Math.PI); l.hip.position.y = hipY; l.hip.position.z = back;
      const [aim, open, bend] = reach(thigh, shin, BB[1] + CRANK * Math.cos(a) + J['ankle.L'][1] - hipY, BB[2] + CRANK * Math.sin(a) - 0.04 - back);
      l.hip.rotation.x = -(aim + open); l.knee.rotation.x = bend; l.ankle.rotation.x = aim + open - bend + 0.12;
      const [aimA, openA, bendA] = reach(upper, fore, BARS[1] + 0.03 - sy, BARS[2] - sz);
      l.shoulder.rotation.set(-(aimA - openA) - lean, 0, 0.05 * l.side); l.elbow.rotation.x = -bendA;
    }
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
