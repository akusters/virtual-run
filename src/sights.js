// More landmarks, one group per course. Positions and outlines: OpenStreetMap. Each model faces x east, z south, in metres.
import * as THREE from 'three';
import { builder, mat, merged } from './landmarks.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (r0, r1, h, n = 12) => new THREE.CylinderGeometry(r1, r0, h, n);
const shapeOf = (flat) => new THREE.Shape(Array.from({ length: flat.length / 2 }, (_, i) => new THREE.Vector2(flat[i * 2], -flat[i * 2 + 1])));
const prism = (flat, h) => new THREE.ExtrudeGeometry(shapeOf(flat), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);
/** A straight member between two points. */
const beams = (add) => (a, b, r, m, n = 5) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), o = add(new THREE.CylinderGeometry(r, r, d.length(), n), m); o.position.copy(A).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return o; };

/** Shorewood's 1,081 ft television tower: three legs, no guy wires. */
function tvTower() {
  const g = new THREE.Group(), add = builder(g), beam = beams(add), steel = mat(0xb9bdbf), dark = mat(0x8d9396), H = 300, n = 26;
  const wide = (y) => 1.3 + 15.5 * (1 - y / H) ** 1.5, at = (k, y) => { const a = (k / 3) * Math.PI * 2 + 0.4, r = wide(y); return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let i = 0; i < n; i++) { const y0 = H * (1 - (1 - i / n) ** 1.25), y1 = H * (1 - (1 - (i + 1) / n) ** 1.25), t = 0.5 - 0.28 * (i / n); for (let k = 0; k < 3; k++) { beam(at(k, y0), at(k, y1), t, steel); beam(at(k, y1), at(k + 1, y1), t * 0.45, dark, 4); beam(at(k, y0), at(k + 1, y1), t * 0.45, dark, 4); beam(at(k + 1, y0), at(k, y1), t * 0.45, dark, 4); } }
  add(tube(0.9, 0.5, 29, 8), mat(0xe4e2dc), 0, H + 14.5, 0); for (const y of [95, 180, 262, 329]) add(new THREE.SphereGeometry(1.1, 8, 6), mat(0xc4342b, { emissive: 0x8a1a14 }), y === 329 ? 0 : wide(y), y, 0);
  add(box(16, 5, 9), mat(0xb7a78c), 26, 2.4, 6); return g;
}

/** Downtown Milwaukee: height, finish (0 pale stone, 1 brick, 2 glass), outline. */
const SKYLINE = [
  [183,0,-148,106,-149,93,-111,90,-110,103],
  [181,0,-158,119,-161,81,-101,76,-97,114],
  [168,2,17,-67,1,-62,-3,-81,1,-83,4,-67,25,-75,56,-95,44,-83],
  [168,2,36,-101,21,-89,28,-77,54,-96,43,-106],
  [168,0,-1,-104,17,-105,25,-91,1,-81],
  [165,2,4,-67,28,-77,21,-89,1,-81],
  [165,2,36,-101,24,-92,17,-105,-1,-104,1,-83,-5,-80,-5,-88,-1,-89,-3,-108,23,-110],
  [158,2,-2,-101,-5,-101,-6,-113,27,-115,31,-107,28,-104,23,-110,-3,-108],
  [158,0,97,207,79,205,79,226,96,225],
  [154,2,93,198,88,197,81,205,97,207,96,225,81,226,88,235,96,229,99,215],
  [149,2,-5,-81,-12,-80,-10,-64,1,-66],
  [140,0,87,198,73,197,68,212,69,226,80,240,92,234,86,234,79,226,79,205],
  [136,0,42,-342,51,-343,53,-350,62,-351,56,-352,53,-358,64,-359,64,-365,76,-366,78,-341,68,-329,72,-327,43,-325],
  [136,0,51,-343,58,-332,66,-333,70,-339,69,-347,63,-351,53,-350],
  [127,0,75,-357,71,-354,75,-339,68,-329,43,-327,42,-342,50,-344,58,-332,66,-333,70,-339,69,-347,54,-355],
  [124,0,-452,69,-423,93,-421,127,-438,128,-475,96,-477,62,-461,61],
  [120,0,-25,-159,-15,-160,-16,-170,-20,-169,-22,-173,-16,-177,-17,-187,-27,-187,-28,-180,-32,-180,-34,-186,-44,-185,-43,-175,-37,-173,-39,-168,-43,-168,-42,-158,-33,-158,-29,-165],
  [118,2,-212,-135,-264,-130,-266,-155,-214,-158],
  [116,0,41,-390,43,-365,76,-368,78,-395],
  [112,2,53,-369,53,-366,76,-368,76,-373],
  [111,0,-37,-158,-33,-158,-33,-151,-23,-152,-23,-159,-20,-159,-18,-140,-35,-138],
  [109,0,-42,-158,-37,-158,-35,-138,-40,-138],
  [109,0,-18,-140,-20,-159,-15,-160,-13,-140],
  [83,1,-239,-23,-236,14,-200,11,-203,-25],
  [79,2,-43,190,-44,181,-25,179,-25,189],
  [77,2,-17,190,-10,190,-11,176,-19,177],
  [76,2,-13,163,-13,168,-8,168,-5,198,-10,202,-71,207,-74,168],
  [76,1,-226,-4,-213,-5,-214,-14,-227,-13],
  [74,0,-344,-199,-346,-212,-331,-213,-330,-201],
  [73,0,-441,-38,-443,-50,-436,-60,-427,-63,-416,-58,-412,-43,-419,-33,-431,-31],
  [73,1,-228,-4,-226,-1,-213,-2,-211,-15,-214,-19,-227,-18],
  [72,2,-331,-224,-334,-213,-331,-213,-330,-201,-344,-199,-339,-157,-322,-158,-321,-214,-325,-226],
  [70,0,67,-214,74,-214,73,-227,85,-228,84,-244,79,-244,78,-258,56,-257,57,-245,50,-242,52,-213],
  [68,0,73,-227,58,-226,57,-242,72,-243],
  [67,2,-321,-157,-352,-156,-358,-224,-331,-224,-333,-219,-346,-218,-339,-157,-322,-158,-320,-191],
  [65,0,-527,4,-507,2,-504,33,-542,36,-544,5],
  [65,0,-533,21,-534,13,-516,12,-515,20],
  [65,1,-587,-27,-586,-5,-574,-6,-575,-28],
  [65,1,-585,3,-588,-33,-551,-36,-549,0],
  [58,0,-542,36,-544,5,-539,5,-538,16,-533,15,-533,21,-515,20,-516,12,-522,12,-522,9,-530,13,-530,7,-507,2,-504,33,-519,34,-520,24,-528,25,-527,35],
  [56,1,-557,-24,-557,-27,-551,-27,-551,-36,-588,-33,-587,-27],
  [56,1,-585,3,-586,-5,-556,-11,-549,-9,-549,0],
  [53,0,-631,239,-631,244,-595,241,-598,204,-635,207],
  [43,1,-595,-132,-581,-133,-581,-122,-572,-123,-571,-109,-582,-108,-582,-102,-589,-102],
  [42,1,-578,-140,-574,-143,-575,-151,-589,-150,-583,-136,-595,-135,-594,-119,-600,-119,-593,-95,-556,-98,-559,-134,-578,-133],
  [42,1,-622,71,-610,71,-607,102,-620,103],
];
function skyline() { const g = new THREE.Group(), add = builder(g), M = [mat(0xd8d5cd), mat(0xa08872), mat(0x7f9aaa)]; for (const [h, m, ...p] of SKYLINE) add(prism(p, h + 8), M[m], 0, -8, 0); return g; }

/** The Hoan Bridge: a tied arch over the harbour mouth, with long level approaches. */
function hoan() {
  const g = new THREE.Group(), add = builder(g), beam = beams(add), gold = mat(0xd9b04a), deck = mat(0x9aa3a6), stone = mat(0xc9c6bd), L = 91, D = 36;
  add(box(27, 3, 1500), deck, 0, D, 0); for (let z = -720; z <= 720; z += 60) if (Math.abs(z) > 60) { const h = D + 6; add(box(22, h, 3), stone, 0, D - 1 - h / 2, z + Math.sign(z) * 5); }
  for (const x of [-13, 13]) { const p = (i) => [x, D - 7 + 47 * (1 - (i / 12) ** 2), (i / 12) * (L + 12)]; for (let i = -12; i < 12; i++) { beam(p(i), p(i + 1), 1.5, gold, 6); const [a, y, z] = p(i); if (y > D + 3) beam([a, D, z], [a, y, z], 0.25, gold, 4); } }
  for (const i of [-6, -4, -2, 0, 2, 4, 6]) { const y = D - 7 + 47 * (1 - (i / 12) ** 2), z = (i / 12) * (L + 12); beam([-13, y, z], [13, y, z], 0.8, gold, 5); }
  g.rotation.y = 0.12; return g;
}

/** The Mitchell Park Domes: three glass beehives, 140 ft across and 85 ft high. */
function domes() {
  const g = new THREE.Group(), add = builder(g), pane = mat(0x9fc0cc, { side: THREE.DoubleSide }), rib = mat(0xf0f1ee), stone = mat(0xcfcabf), beam = beams(add), curve = (t) => [21.8 * Math.sqrt(Math.max(0, 1 - t ** 2.3)), 26 * t];
  for (const [x, z] of [[-36, 17], [17, 14], [16, -37]]) {
    const pts = Array.from({ length: 13 }, (_, i) => new THREE.Vector2(...curve(i / 12))); add(new THREE.LatheGeometry(pts, 20), pane, x, 1.2, z); add(tube(22.4, 22.4, 1.6, 30), stone, x, 0.6, z);
    const at = (i, a) => { const [r, y] = curve(Math.min(1, i / 10)); return [x + Math.cos(a) * (r + 0.08), y + 1.2, z + Math.sin(a) * (r + 0.08)]; }, step = Math.PI / 10;
    for (let i = 0; i < 9; i++) for (let k = i % 2; k < 20; k += 2) { const a = k * step; for (const s of [-1, 1]) beam(at(i, a), at(i + 1, a + s * step), 0.13, rib, 3); }
  }
  add(box(32, 5, 26), stone, -8, 2.2, 48); add(box(36, 4, 34), stone, -8, 1.8, -6); return g;
}

/** Soo Line 2714, a 4-6-2 of the 1910s with its tender. */
function locomotive() {
  const g = new THREE.Group(), add = builder(g), black = mat(0x1d1f21), iron = mat(0x33373a), rust = mat(0x5f4a3a), white = mat(0xe9e7df), red = mat(0x7d2a22), along = (r0, r1, l, m, y, z) => { const o = add(tube(r0, r1, l, 18), m, 0, y, z); o.rotation.x = Math.PI / 2; return o; };
  add(box(4.4, 0.4, 24), mat(0x8a8377), 0, 0.1, 0); for (const x of [-0.75, 0.75]) add(box(0.12, 0.16, 24), rust, x, 0.38, 0);
  along(0.98, 0.9, 8.6, black, 2.9, -5); along(1, 1, 1.7, iron, 2.9, -9.9); along(0.72, 0.72, 0.2, black, 2.9, -10.8); add(tube(0.26, 0.34, 1, 12), black, 0, 4.2, -9.9); add(new THREE.SphereGeometry(0.45, 12, 8), black, 0, 3.95, -7.4); add(new THREE.SphereGeometry(0.42, 12, 8), black, 0, 3.95, -4.6);
  const lamp = add(tube(0.24, 0.24, 0.4, 12), white, 0, 3.95, -10.7); lamp.rotation.x = Math.PI / 2;
  add(box(3, 2.5, 2), black, 0, 3.1, 0.3); add(box(3.3, 0.14, 2.6), black, 0, 4.42, 0.4); for (const s of [-1, 1]) { add(box(0.06, 0.75, 0.9), white, s * 1.5, 3.5, 0.2); add(box(0.5, 0.1, 10.4), black, s * 1.35, 2.1, -5.6); }
  add(box(2.9, 2.4, 7.2), black, 0, 2.5, 6); add(box(2.7, 0.5, 4), iron, 0, 3.8, 4.8);
  const wheel = (r, z, m = iron) => { for (const s of [-1, 1]) { const o = add(tube(r, r, 0.14, 18), m, s * 0.85, 0.46 + r, z); o.rotation.z = Math.PI / 2; const h = add(tube(r * 0.86, r * 0.86, 0.15, 18), black, s * 0.86, 0.46 + r, z); h.rotation.z = Math.PI / 2; } };
  for (const z of [-7, -5, -3]) wheel(0.94, z, white); for (const z of [-9.9, -8.6]) wheel(0.42, z); wheel(0.5, -0.6); for (const z of [3.4, 5, 7, 8.6]) wheel(0.42, z);
  for (const s of [-1, 1]) { add(box(0.1, 0.16, 5), white, s * 1.02, 1.2, -5.2); const c = add(tube(0.36, 0.36, 1.3, 12), black, s * 1.2, 1.35, -9.2); c.rotation.x = Math.PI / 2; }
  const nose = add(new THREE.ConeGeometry(1.4, 1.2, 4), black, 0, 0.9, -11.2); nose.rotation.set(-0.7, Math.PI / 4, 0); add(box(2.7, 0.3, 0.3), red, 0, 1.25, -10.9);
  g.rotation.y = -0.3; return g;
}

/** The carousel's ring roof, striped, with its horses. */
function carousel() {
  const g = new THREE.Group(), add = builder(g), red = mat(0xb5392f), cream = mat(0xf1ead7), brass = mat(0xc9a24a), coats = [0xf1efe9, 0x7a5638, 0x2f2b29, 0xcbb79a].map((c) => mat(c));
  for (let i = 0; i < 16; i++) { const c = add(new THREE.ConeGeometry(6.4, 2.4, 1, 1, false, (i / 16) * Math.PI * 2, Math.PI / 8), i % 2 ? cream : red, 0, 4.9, 0); c.material.side = THREE.DoubleSide; }
  add(tube(6.4, 6.4, 0.5, 24), cream, 0, 3.6, 0); add(tube(6, 6, 0.4, 24), mat(0x9d8c72), 0, 0.2, 0); add(tube(1.4, 1.4, 3.4, 14), red, 0, 1.9, 0); add(new THREE.SphereGeometry(0.35, 10, 8), brass, 0, 6.3, 0);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r = i % 2 ? 4.6 : 3.2, x = Math.cos(a) * r, z = Math.sin(a) * r, y = 1.25 + (i % 3) * 0.16, h = new THREE.Group(), up = builder(h), m = coats[i % 4]; up(box(0.34, 0.45, 1.1), m, 0, 0, 0); const n = up(box(0.24, 0.7, 0.28), m, 0, 0.45, 0.55); n.rotation.x = 0.5; up(box(0.22, 0.25, 0.5), m, 0, 0.75, 0.85); for (const [p, q] of [[-0.1, -0.45], [0.1, -0.45], [-0.1, 0.45], [0.1, 0.45]]) up(box(0.1, 0.6, 0.1), m, p, -0.45, q); up(box(0.38, 0.12, 0.4), red, 0, 0.26, 0); h.position.set(x, y, z); h.rotation.y = -a; g.add(h); add(tube(0.04, 0.04, 3.2, 6), brass, x, 2, z); }
  return g;
}

/** Warner Park's ballpark, home of the Mallards: green fence, stands behind home plate, six light towers. */
const FENCE = [58, -67, 77, 5, 84, 39, 86, 51, 81, 57, 73, 68, 61, 84, 42, 82, -3, 71, -54, 48, -51, 13, -52, -18, -46, -40, -8, -58, 30, -72];
function duckPond() {
  const g = new THREE.Group(), add = builder(g), green = mat(0x24583a), seat = mat(0x2f6e4a), grey = mat(0xa9acab), dirt = mat(0xa5714a), white = mat(0xf0eee6), P = [];
  for (let i = 0; i < FENCE.length; i += 2) P.push([FENCE[i], FENCE[i + 1]]);
  P.forEach(([x, z], i) => { const [u, v] = P[(i + 1) % P.length], w = Math.hypot(u - x, v - z), o = add(box(w, 3.2, 0.2), green, (x + u) / 2, 1.6, (z + v) / 2); o.rotation.y = -Math.atan2(v - z, u - x); });
  // Home plate is the south-east corner; the foul lines run west and north.
  const home = [54, 37], disc = add(tube(15, 15, 0.1, 28), dirt, home[0] - 14, 0.1, home[1] - 14); disc.receiveShadow = true;
  add(tube(4, 4, 0.14, 18), dirt, home[0], 0.1, home[1]); add(tube(2.7, 2.7, 0.3, 14), dirt, home[0] - 13, 0.2, home[1] - 13); for (const [a, b, w, d] of [[-42, 0, 84, 0.12], [0, -42, 0.12, 84]]) add(box(w, 0.16, d), white, home[0] + a, 0.12, home[1] + b);
  for (let r = 0; r < 9; r++) { add(box(56 - r, 0.45, 0.9), r % 3 ? seat : grey, 30, 1.2 + r * 0.45, 48 + r * 0.9); add(box(0.9, 0.45, 56 - r), r % 3 ? seat : grey, 66 + r * 0.9, 1.2 + r * 0.45, 12); }
  add(box(20, 4, 5), white, 44, 6.6, 58); add(box(21, 0.3, 7), green, 44, 8.8, 58);
  const board = add(box(17, 8, 0.6), mat(0x17351f), -44, 6.5, -20); board.rotation.y = Math.PI / 4; const sign = add(box(15, 1.7, 0.2), mat(0xe5b93a), -43.5, 9.2, -19.6); sign.rotation.y = Math.PI / 4;
  for (const [x, z] of [[-48, 40], [10, 66], [74, 60], [70, 10], [48, -56], [-40, -34]]) { add(tube(0.35, 0.2, 26, 8), grey, x, 13, z); const o = add(box(5, 2.6, 0.5), white, x, 26, z); o.rotation.y = Math.atan2(10 - x, -z); }
  return g;
}

/** The State Capitol across Lake Mendota: four wings under a 284 ft dome of white granite. */
function capitol() {
  const g = new THREE.Group(), add = builder(g), w = mat(0xeeede6), shade = mat(0xb9b9b2);
  for (const a of [0, 1, 2, 3]) { const o = add(box(27, 24, 40), w, Math.sin(a * Math.PI / 2) * 46, 12, Math.cos(a * Math.PI / 2) * 46); o.rotation.y = a * Math.PI / 2; }
  add(box(46, 28, 46), w, 0, 14, 0); add(tube(17, 17, 9, 28), w, 0, 32, 0); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; add(tube(0.8, 0.8, 10, 6), w, Math.cos(a) * 15.5, 41, Math.sin(a) * 15.5); }
  add(tube(12.5, 12.5, 11, 24), shade, 0, 41, 0); add(tube(16, 15, 3, 28), w, 0, 47.5, 0); add(new THREE.SphereGeometry(14, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.45, 1), w, 0, 49, 0); add(tube(3.4, 2.8, 8, 14), w, 0, 72, 0); add(new THREE.SphereGeometry(2.8, 12, 8), w, 0, 76, 0); add(tube(0.8, 0.5, 8, 8), mat(0xd2a93c), 0, 82, 0);
  return g;
}

/** Oak Creek's power plant: boiler houses and stacks on the shore. */
function powerPlant() {
  const g = new THREE.Group(), add = builder(g), pale = mat(0xc9ccca), blue = mat(0x8e9ba3), stack = mat(0xd9d7d0), red = mat(0xb04a3e);
  add(box(60, 62, 150), pale, 0, 31, 120); add(box(70, 80, 95), blue, -60, 40, -300); add(box(60, 40, 120), pale, -60, 20, -190);
  for (const [x, z, h, r] of [[-20, 345, 140, 5], [70, 105, 150, 5.5], [35, 12, 150, 5.5], [-240, -593, 168, 9]]) { add(tube(r, r * 0.72, h, 18), stack, x, h / 2, z); add(tube(r * 0.75, r * 0.74, 5, 18), red, x, h - 3, z); }
  return g;
}

/** The harbour light of 1866: a square cream-brick tower without its lantern, on a keeper's house, by the 120 ft storm-warning tower. */
function harborLight() {
  const g = new THREE.Group(), add = builder(g), beam = beams(add), brick = mat(0xd9c89a), roof = mat(0x5b5047), white = mat(0xf0ede2), pane = mat(0x47555c), steel = mat(0x9da2a3);
  const gable = (w, h, l, x, y, z, turn) => { const o = add(new THREE.ExtrudeGeometry(new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, h]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: l, bevelEnabled: false }).translate(0, 0, -l / 2), roof, x, y, z); o.rotation.y = turn; };
  add(box(10, 4.6, 7), brick, 8, 2.3, 1.5); gable(8, 3.6, 10.8, 8, 4.6, 1.5, Math.PI / 2); add(box(3.3, 11.4, 3.3), brick, 14.4, 5.7, 1.5); add(box(3.9, 0.3, 3.9), white, 14.4, 11.4, 1.5); const cap = add(new THREE.ConeGeometry(2.9, 1.7, 4), roof, 14.4, 12.4, 1.5); cap.rotation.y = Math.PI / 4;
  for (const x of [5, 8, 11]) for (const s of [-1, 1]) add(box(1, 1.6, 0.12), pane, x, 2.4, 1.5 + s * 3.5); for (const y of [4, 8.4]) { add(box(0.8, 1.5, 3.4), pane, 14.4, y, 1.5); add(box(3.4, 1.5, 0.8), pane, 14.4, y, 1.5); }
  add(box(15, 5.4, 13), white, -14, 2.7, 9.5); gable(14, 4, 15.6, -14, 5.4, 9.5, Math.PI / 2); add(box(5, 13, 5), white, -14, 6.5, 14.5); const hat = add(new THREE.ConeGeometry(4.4, 2.6, 4), roof, -14, 14.2, 14.5); hat.rotation.y = Math.PI / 4; add(box(5.1, 1.4, 5.1), pane, -14, 11.6, 14.5);
  const at = (k, y) => { const r = 3.4 * (1 - y / 42) + 0.3, a = (k * Math.PI) / 2 + Math.PI / 4; return [-33 + Math.cos(a) * r, y, -12 + Math.sin(a) * r]; };
  for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) { const y = i * 4.3, t = y + 4.3; beam(at(k, y), at(k, t), 0.11, steel, 4); beam(at(k, t), at(k + 1, t), 0.06, steel, 3); beam(at(k, y), at(k + 1, t), 0.05, steel, 3); }
  add(tube(0.08, 0.05, 4, 6), steel, -33, 35.6, -12); return g;
}

/** A pedestal water tower. */
function waterTower() { const g = new THREE.Group(), add = builder(g), m = mat(0xdfe5e6); add(tube(4.6, 2, 7, 20), m, 0, 3.5, 0); add(tube(2, 2, 30, 20), m, 0, 21, 0); add(tube(2, 9, 5, 26), m, 0, 37, 0); add(new THREE.SphereGeometry(9.4, 28, 14).scale(1, 0.68, 1), m, 0, 41.5, 0); return g; }

/** A church tower with a spire, set against the mapped church. */
function steeple(stone, trim, h, spire) {
  const g = new THREE.Group(), add = builder(g), s = mat(stone), t = mat(trim), pane = mat(0x3f4a52), w = 5.6;
  add(box(w, h, w), s, 0, h / 2, 0); add(box(w + 0.7, 0.5, w + 0.7), t, 0, h, 0); for (const y of [h * 0.35, h * 0.72]) { add(box(1.5, 3.2, w + 0.1), pane, 0, y, 0); add(box(w + 0.1, 3.2, 1.5), pane, 0, y, 0); }
  const n = spire > 9 ? 8 : 4; add(box(w - 1.2, 3.6, w - 1.2), t, 0, h + 1.9, 0); const c = add(new THREE.ConeGeometry(w * 0.48, spire, n), t, 0, h + 3.7 + spire / 2, 0); c.rotation.y = Math.PI / n; add(box(0.12, 1.8, 0.12), t, 0, h + spire + 4.4, 0); add(box(0.9, 0.12, 0.12), t, 0, h + spire + 4.7, 0); return g;
}

const far = 7000;
export const SIGHTS = [
  { name: 'Shorewood TV Tower', lat: 43.0906, lon: -87.89731, height: 329, within: 420, reach: far, make: () => merged(tvTower(), 6000), keepOff: 22 },
  { name: 'Downtown Milwaukee', lat: 43.0392, lon: -87.9005, height: 183, within: 1500, reach: far, make: () => merged(skyline(), 6000, 3.7), covers: SKYLINE.map(([, , ...p]) => p) },
  { name: 'Hoan Bridge', lat: 43.0253, lon: -87.8988, height: 76, within: 2600, reach: far, make: () => merged(hoan(), 6000) },
  { name: 'Mitchell Park Domes', lat: 43.0265, lon: -87.9459, height: 27, within: 1150, reach: 2500, make: () => merged(domes(), 4500), keepOff: 75, open: 130 },
  { name: 'Soo Line locomotive 2714', lat: 43.7946, lon: -88.44654, height: 5, within: 70, make: () => merged(locomotive(), 2500), keepOff: 14, open: 40 },
  { name: 'Lakeside Park carousel', lat: 43.79683, lon: -88.44652, height: 7, within: 60, make: () => merged(carousel(), 2500), keepOff: 8, open: 32 },
  { name: 'The Duck Pond, Warner Park', lat: 43.1308, lon: -89.3673, height: 26, within: 130, make: () => merged(duckPond(), 3000), keepOff: 88, base: Array.from({ length: FENCE.length / 2 }, (_, i) => [FENCE[i * 2], FENCE[i * 2 + 1]]) },
  { name: 'State Capitol', lat: 43.07469, lon: -89.38417, height: 87, within: 5600, reach: 9000, make: () => merged(capitol(), 7000) },
  { name: 'Mendota water tower', lat: 43.13434, lon: -89.39886, height: 48, quiet: true, make: () => merged(waterTower(), 3500), keepOff: 9 },
  { name: 'Water tower, Mount Pleasant', lat: 42.70367, lon: -87.88048, height: 48, quiet: true, make: () => merged(waterTower(), 3500), keepOff: 9 },
  { name: 'Oak Creek Power Plant', lat: 42.845, lon: -87.8285, height: 168, within: 3300, reach: far, make: () => merged(powerPlant(), 6000) },
  { name: 'Racine Harbor Lighthouse', lat: 42.7341, lon: -87.7784, height: 14, within: 110, make: () => merged(harborLight(), 3000), keepOff: 24, open: 45 },
  { name: 'First Presbyterian Church', lat: 41.53683, lon: -90.56995, height: 32, within: 60, quiet: true, make: () => merged(steeple(0xc7b390, 0x6d6a63, 19, 9), 3000) },
  { name: 'St John’s United Methodist Church', lat: 41.53452, lon: -90.57355, height: 34, within: 70, quiet: true, make: () => merged(steeple(0xb3a489, 0x5e6063, 20, 10), 3000) },
  { name: 'First Congregational Church, Wauwatosa', lat: 43.05101, lon: -88.01070, height: 38, within: 90, make: () => merged(steeple(0x9a5a45, 0xf1efe8, 17, 15), 3000) },
];

/** Bridges over the course. `style`: road, foot, rail, glass (a skywalk) or viaduct. `wide`: metres. */
export const OVERPASSES = [
  [43.07109, -87.89206, 43.07109, -87.89169, 20, 'road'], [43.06853, -87.89162, 43.06857, -87.89119, 4, 'foot'], [43.06742, -87.89131, 43.06742, -87.89095, 15, 'road'], [43.06615, -87.8911, 43.06615, -87.89074, 14, 'road'],
  [43.06015, -87.88885, 43.06015, -87.88842, 21, 'road'], [43.05947, -87.88809, 43.0598, -87.88808, 16, 'road'], [43.05864, -87.88689, 43.05844, -87.88708, 17, 'road'], [43.05733, -87.88648, 43.05756, -87.88626, 18, 'road'], [43.05575, -87.88643, 43.05571, -87.88616, 14, 'road'],
  [43.0310, -87.9577, 43.0226, -87.9577, 22, 'viaduct'], [43.02654, -87.96675, 43.02625, -87.96588, 22, 'road'], [43.02771, -87.96607, 43.02771, -87.96668, 5, 'foot'],
  [41.52457, -90.57424, 41.52457, -90.57393, 9, 'rail'], [41.53495, -90.5471, 41.53449, -90.54696, 7, 'rail'], [41.52244, -90.56989, 41.5221, -90.56944, 10, 'rail'], [41.5294, -90.5742, 41.5294, -90.57388, 5, 'glass'],
  [43.05536, -88.02791, 43.05514, -88.02746, 11, 'rail'],
].map(([a, b, c, d, wide, style]) => ({ from: { lat: a, lon: b }, to: { lat: c, lon: d }, wide, style }));
