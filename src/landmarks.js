// Landmarks drawn on any route that passes them, without loading map data. Positions and outlines: OpenStreetMap.
import * as THREE from 'three';
import { SIGHTS } from './sights.js';
import { bake, makeFondDuLac, makeLighthouse } from './look.js';

export const mat = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
export const builder = (g) => (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };

/** Eagle Bluff: a 43 ft square tower of cream brick set cornerwise against the keeper's house. */
function eagleBluff() {
  const g = new THREE.Group(), add = builder(g), brick = mat(0xd9c48f), roof = mat(0x9c3327), dark = mat(0x24282b), white = mat(0xf0ede2), pane = mat(0x4b5f69);
  add(new THREE.BoxGeometry(8.6, 5.2, 7.2), brick, 0, 2.4, 0);
  const gable = new THREE.Shape([[-4.1, 0], [4.1, 0], [0, 3.4]].map(([x, y]) => new THREE.Vector2(x, y)));
  add(new THREE.ExtrudeGeometry(gable, { depth: 8.4, bevelEnabled: false }).translate(0, 0, -4.2).rotateY(Math.PI / 2), brick, 0, 4.95, 0);
  for (const s of [-1, 1]) { const p = add(new THREE.BoxGeometry(9.6, 0.18, 5.6), roof, 0, 6.65, s * 2.16); p.rotation.x = s * 0.69; }
  add(new THREE.BoxGeometry(0.8, 2.2, 0.8), brick, -2.8, 8.4, 0);
  for (const x of [-2.6, 0, 2.6]) for (const s of [-1, 1]) { add(new THREE.BoxGeometry(1.15, 1.9, 0.1), white, x, 2.6, s * 3.62); add(new THREE.BoxGeometry(0.85, 1.6, 0.14), pane, x, 2.6, s * 3.62); }
  const t = new THREE.Group(), up = builder(t); t.position.set(4.6, 0, -3.8); t.rotation.y = Math.PI / 4;
  up(new THREE.BoxGeometry(3, 10.4, 3), brick, 0, 5, 0); up(new THREE.BoxGeometry(3.7, 0.3, 3.7), dark, 0, 10.3, 0);
  for (const s of [-1, 1]) { up(new THREE.BoxGeometry(3.6, 0.05, 0.05), dark, 0, 11.3, s * 1.78); up(new THREE.BoxGeometry(0.05, 0.05, 3.6), dark, s * 1.78, 11.3, 0); for (const o of [-1.78, -0.9, 0, 0.9]) { up(new THREE.BoxGeometry(0.05, 0.9, 0.05), dark, o, 10.9, s * 1.78); up(new THREE.BoxGeometry(0.05, 0.9, 0.05), dark, s * 1.78, 10.9, -o); } }
  for (const y of [3.2, 7]) for (const s of [-1, 1]) { up(new THREE.BoxGeometry(0.8, 1.5, 0.1), pane, 0, y, s * 1.5); up(new THREE.BoxGeometry(0.1, 1.5, 0.8), pane, s * 1.5, y, 0); }
  up(new THREE.CylinderGeometry(1.05, 1.05, 0.7, 10), dark, 0, 10.8, 0); up(new THREE.CylinderGeometry(1, 1, 1.2, 10), mat(0x9fb9c4), 0, 11.7, 0);
  up(new THREE.ConeGeometry(1.3, 0.95, 10), roof, 0, 12.75, 0); up(new THREE.SphereGeometry(0.2, 10, 8), dark, 0, 13.3, 0);
  g.add(t); g.rotation.y = 0.25; return g;
}

/** The Quadracci Pavilion: glass hall, 217 ft wings of white fins, leaning mast and cable-stayed footbridge. */
function artMuseum() {
  const g = new THREE.Group(), add = builder(g), white = mat(0xf4f4f1, { side: THREE.DoubleSide }), glass = mat(0x7f9cab, { side: THREE.DoubleSide }), stone = mat(0xdfddd6);
  const beam = (a, b, r, m = white, n = 6) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), o = add(new THREE.CylinderGeometry(r, r, d.length(), n), m); o.position.copy(A).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return o; };
  add(new THREE.BoxGeometry(38, 8, 78), stone, -3, 3.6, -64); add(new THREE.BoxGeometry(38.4, 1, 78.4), white, -3, 8, -64); // galleries to the north
  add(new THREE.BoxGeometry(34, 5, 22), stone, -2, 2, 32);
  // The hall is a glass prow pointing at the lake.
  const hall = new THREE.Shape([[-17, -13], [10, -13], [25, 0], [10, 13], [-17, 13]].map(([x, y]) => new THREE.Vector2(x, y)));
  add(new THREE.ExtrudeGeometry(hall, { depth: 5, bevelEnabled: false }).rotateX(-Math.PI / 2), white);
  const top = [], ridge = [[-15, 27.4], [24, 15]], rim = [[-17, -13], [10, -13], [25, 0], [10, 13], [-17, 13]];
  const tri = (a, b, c) => top.push(...a, ...b, ...c), P = (i, y) => [rim[i][0], y, rim[i][1]], R0 = [ridge[0][0], ridge[0][1], 0], R1 = [ridge[1][0], ridge[1][1], 0];
  tri(P(0, 5), P(1, 5), R0); tri(P(1, 5), R1, R0); tri(P(1, 5), P(2, 5), R1); tri(P(2, 5), P(3, 5), R1); tri(P(3, 5), P(4, 5), R0); tri(P(3, 5), R0, R1); tri(P(4, 5), P(0, 5), R0);
  const skin = new THREE.BufferGeometry(); skin.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); skin.computeVertexNormals(); add(skin, glass);
  for (let i = 0; i <= 9; i++) for (const s of [-1, 1]) { const k = i / 9, x = -16 + k * 26; beam([x, 5, s * 13], [-15 + k * 39, 27.4 - k * 12.4, 0], 0.28); }
  // The spine leans at 48 degrees with the mast, and the fins hang from it.
  const lean = (48 * Math.PI) / 180, M0 = [-19, 3, 0], tip = [M0[0] + 47 * Math.cos(lean) / Math.sin(lean), 50.1, 0]; beam(M0, tip, 0.9, white, 12);
  for (let i = 0; i < 36; i++) for (const s of [-1, 1]) {
    const k = i / 35, x = -14 + k * 37, y = 28.5 - k * 9, len = 32 - 24 * k ** 1.25, z = s * len, drop = (a) => y + 5.5 * Math.sin(a * 2.2) * (len / 32) - 5 * a * a * (len / 32);
    for (let j = 0; j < 3; j++) beam([x + j * 0.5, drop(j / 3), (z * j) / 3], [x + (j + 1) * 0.5, drop((j + 1) / 3), (z * (j + 1)) / 3], 0.3 - j * 0.07, white, 4);
  }
  add(new THREE.BoxGeometry(73, 0.7, 5), white, -55, 5.6, 0); for (const s of [-1, 1]) add(new THREE.BoxGeometry(73, 0.08, 0.08), white, -55, 7, s * 2.4);
  for (let i = 0; i < 11; i++) { const q = 0.5 + i * 0.045; beam([-28 - i * 6, 6, 0], [M0[0] + (tip[0] - M0[0]) * q, M0[1] + (tip[1] - M0[1]) * q, 0], 0.07, white, 4); }
  return g;
}

/**
 * American Family Field, laid out on its mapped outline (x east, z south, metres): straight walls behind the foul
 * lines, a curved outfield wall, a round entrance front with a clock tower, and roof panels that fan out from home plate.
 */
const BOWL = [[-28, -79], [-41, -76], [-54, -69], [-66, -59], [-77, -47], [-85, -33], [-91, -18], [-93, -3], [-94, 12], [-82, 12], [-49, 156], [-22, 153], [5, 147], [36, 134], [66, 116], [92, 92], [112, 66], [126, 36], [133, 6], [134, -15], [147, -16], [148, -67], [-14, -71]];
function ballpark() {
  const g = new THREE.Group(), add = builder(g), brick = mat(0xa2543c), pale = mat(0xdccfb6), glass = mat(0x4d6c7c), steel = mat(0xb9c3bd, { side: THREE.DoubleSide }), other = mat(0x9daaa3, { side: THREE.DoubleSide }), green = mat(0x2c5547), clear = mat(0x6d8c9b, { side: THREE.DoubleSide });
  const mesh = (pos, m) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals(); return add(geo, m); };
  const bar = (A, B, r, m) => { const p = new THREE.Vector3(...A), d = new THREE.Vector3(...B).sub(p), o = add(new THREE.CylinderGeometry(r, r, d.length(), 5), m); o.position.copy(p).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
  // Brick walls in bays, each with a tall arched window between pale piers.
  BOWL.forEach(([ax, az], i) => {
    const [bx, bz] = BOWL[(i + 1) % BOWL.length], long = Math.hypot(bx - ax, bz - az), bays = Math.max(1, Math.round(long / 13)), w = long / bays, h = i >= 10 && i < 19 ? 24 : 20, out = Math.atan2(bz - az, -(bx - ax)) + Math.PI;
    for (let k = 0; k < bays; k++) {
      const u = (k + 0.5) / bays, bay = new THREE.Group(), put = builder(bay);
      put(new THREE.BoxGeometry(w + 0.8, h + 14, 3), brick, 0, h / 2 - 7, 0); put(new THREE.BoxGeometry(w + 1, 1.5, 4), pale, 0, h, 0); put(new THREE.BoxGeometry(w + 1, 0.8, 3.6), pale, 0, 6, 0); put(new THREE.BoxGeometry(1.4, h, 4.2), pale, w / 2, h / 2, 0);
      if (w > 6) { put(new THREE.BoxGeometry(w * 0.56, h * 0.4, 3.5), glass, 0, 7 + h * 0.2, 0); put(new THREE.CylinderGeometry(w * 0.28, w * 0.28, 3.5, 14).rotateX(Math.PI / 2), glass, 0, 7 + h * 0.4, 0); }
      bay.position.set(ax + (bx - ax) * u, 0, az + (bz - az) * u); bay.rotation.y = out; g.add(bay);
    }
  });
  add(new THREE.ShapeGeometry(new THREE.Shape(BOWL.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), other, 0, 19, 0);
  // Clock tower beside the entrance.
  add(new THREE.BoxGeometry(12, 42, 12), brick, -21, 14, -76); add(new THREE.BoxGeometry(13.4, 1.4, 13.4), pale, -21, 27, -76); add(new THREE.BoxGeometry(13.4, 1.4, 13.4), pale, -21, 35, -76);
  add(new THREE.ConeGeometry(9.4, 7, 4).rotateY(Math.PI / 4), green, -21, 39, -76);
  for (const [x, z] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) { const d = add(new THREE.CylinderGeometry(3, 3, 0.6, 20), pale, -21 + x * 6.1, 31, -76 + z * 6.1); if (x) d.rotation.z = Math.PI / 2; else d.rotation.x = Math.PI / 2; }
  // Seven arched panels from behind home plate to the outfield wall, the middle one highest.
  const N = 7, rad = Math.PI / 180, peak = [44, 54, 65, 76, 65, 54, 44], long = 22;
  const at = (k, t, i) => {
    const q = 1 - t, ix = q * q * -48 + 2 * q * t * -76 + t * t * -82, iz = q * q * -65 + 2 * q * t * -52 + t * t * -22, a = (-11 + 97 * t) * rad;
    const e = k + 0.12 * Math.sin(Math.PI * k); // steeper over the seats, long fall to the outfield
    return [ix + (-52 + 177 * Math.cos(a) - ix) * k, 24 + peak[i] * Math.sin(Math.PI * e ** 0.94) ** 0.62, iz + (-28 + 177 * Math.sin(a) - iz) * k];
  };
  const low = (p, y = 19) => [p[0], y, p[2]];
  for (let i = 0; i < N; i++) {
    const roof = [], t0 = i / N, t1 = (i + 1) / N, ends = [];
    for (let j = 0; j < long; j++) {
      const k = j / long, l = (j + 1) / long, A = at(k, t0, i), B = at(k, t1, i), C = at(l, t1, i), D = at(l, t0, i); roof.push(...A, ...B, ...C, ...A, ...C, ...D);
      bar(A, D, 0.9, green); bar(B, C, 0.9, green);
      // Glass fills the step down to the next panel, and the great arches over the foul lines.
      if (i) { const E = at(k, t0, i - 1), F = at(l, t0, i - 1); ends.push(...A, ...D, ...F, ...A, ...F, ...E); }
      if (!i) { ends.push(...A, ...D, ...low(D), ...A, ...low(D), ...low(A)); if (j) bar(low(A), A, 0.5, pale); }
      if (i === N - 1) { ends.push(...B, ...C, ...low(C), ...B, ...low(C), ...low(B)); if (j) bar(low(B), B, 0.5, pale); }
    }
    for (const k of [0, 1]) { const A = at(k, t0, i), B = at(k, t1, i); ends.push(...A, ...B, ...low(B), ...A, ...low(B), ...low(A)); }
    mesh(roof, i % 2 ? steel : other); mesh(ends, clear);
  }
  for (const y of [34, 48]) for (const [t, i] of [[0, 0], [1, N - 1]]) { const line = []; for (let j = 0; j <= 60; j++) { const p = at(j / 60, t, i); if (p[1] > y) line.push(low(p, y)); } bar(line[0], line[line.length - 1], 0.45, pale); }
  return g;
}

/** The ballpark's own parking lots, as x, z pairs from its centre. */
const LOTS = [[300,-317,319,-202,328,-197,362,-204,365,-212,346,-323],[147,-82,148,-103,140,-126,146,-132,143,-139,114,-135,101,-117,100,-83],[194,182,212,112,280,129,262,188,208,191,196,189],[302,178,315,125,353,110,379,114,360,192],[-316,14,-372,13,-429,-18,-470,-54,-480,-69,-484,-86,-471,-143,-296,-86,-308,-34,-308,11],[-296,6,-305,9,-306,-1,-292,-85,-132,-37,-138,-6,-143,-6,-149,9,-236,-13,-264,-9],[-144,-40,-290,-90,-268,-141,-241,-182,-111,-77,-132,-37],[-255,-193,-243,-187,-272,-144,-294,-91,-469,-148,-452,-191,-425,-245,-385,-270,-372,-264,-360,-279],[-252,-195,-345,-273,-304,-311,-206,-361,-184,-324,-179,-296,-228,-259,-204,-227,-243,-187],[-70,-294,-141,-269,-156,-304,-167,-365,-111,-385,-81,-384,-64,-295],[-133,-268,-64,-291,-42,-177,-81,-165,-139,-265],[250,-292,259,-301,259,-318,182,-318,169,-302,166,-277,175,-244,170,-229,177,-204,238,-199,275,-201,286,-216,276,-278,251,-284],[349,7,376,5,385,-5,384,-95,379,-133,369,-145,314,-146,315,4],[339,15,349,7,315,4,314,-146,299,-146,299,-151,233,-151,233,-146,209,-142,230,-41,222,72,273,84,320,88,328,82,334,69],[40,321,49,328,78,336,90,334,107,269,105,265,56,257],[23,199,21,179,39,176,36,170,53,162,64,169,74,162,88,164,97,175,98,188,105,189,125,171,130,153,103,174,82,146,111,121,133,94,149,106,134,174,114,194,105,200,42,204,41,197],[66,-109,66,-102,5,-104,5,-127,-28,-127,-59,-291,-18,-296,44,-294,75,-212,73,-175,64,-148,62,-126,58,-126],[-74,-372,-59,-295,26,-300,25,-311,1,-335,-21,-376,-36,-380]];

const corners = (l) => Array.from({ length: l.length / 2 }, (_, i) => [l[i * 2], l[i * 2 + 1]]);
/** A solid standing on an outline of x east, z south, from `low` to `low + h`. */
const block = (pts, h, low = 0, grow = 1) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x * grow, -z * grow))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, low, 0);
/** Visits evenly spaced spots along an outline, with the way the wall faces. */
const along = (pts, gap, visit) => pts.forEach(([ax, az], i) => { const [bx, bz] = pts[(i + 1) % pts.length], long = Math.hypot(bx - ax, bz - az), n = Math.floor(long / gap); for (let k = 0; k < n; k++) { const u = (k + 0.5) / n; visit(ax + (bx - ax) * u, az + (bz - az) * u, Math.atan2(-(bz - az), bx - ax), long / n); } });

/** Festival Hall, Racine: the mapped outline. Height, glass and colours are a plain guess. */
const HALL = corners([17,-16,31,-18,35,-14,36,-9,32,-4,33,1,26,9,19,10,11,21,19,26,19,30,11,33,6,33,3,37,-3,38,-8,35,-10,22,-16,16,-25,10,-31,6,-33,-8,-27,-15,-22,-21,-17,-30,-7,-30,-4,-32,1,-28,12,-19]);
function festivalHall() {
  const g = new THREE.Group(), add = builder(g), wall = mat(0xd9d3c4), glass = mat(0x54727f), roof = mat(0x8e9a9c), trim = mat(0xf1efe8);
  add(block(HALL, 13, -6), wall); add(block(HALL, 0.7, 7, 1.05), trim); add(block(HALL, 2.6, 7.6, 0.62), glass); add(block(HALL, 0.6, 10.2, 0.68), roof);
  along(HALL, 3.4, (x, z, a, w) => { const p = add(new THREE.BoxGeometry(w * 0.74, 4.2, 0.4), glass, x, 3, z); p.rotation.y = a; });
  return g;
}

/** Racine Zoo's Vanishing Kingdom (1939): castle-like, of brick. Outline mapped; towers and battlements approximate. */
const KINGDOM = corners([-12,16,-12,-19,-5,-20,0,-20,0,-23,4,-23,4,-20,16,-19,17,15,13,17,6,19,-1,19,-1,17,-8,16,-7,13]);
function kingdom() {
  const g = new THREE.Group(), add = builder(g), brick = mat(0xa9785a), pale = mat(0xd9cdb4), dark = mat(0x3b3b3d);
  add(block(KINGDOM, 14, -6), brick); add(block(KINGDOM, 0.4, 7.2, 1.02), pale);
  along(KINGDOM, 1.9, (x, z, a) => { const p = add(new THREE.BoxGeometry(1, 1, 0.6), brick, x, 8.4, z); p.rotation.y = a; });
  along(KINGDOM, 5, (x, z, a) => { const p = add(new THREE.BoxGeometry(1.1, 2.6, 0.3), dark, x, 3.4, z); p.rotation.y = a; });
  for (const [x, z] of [[-12, -19], [16, -19], [17, 15], [-12, 16]]) { add(new THREE.CylinderGeometry(2.6, 2.7, 17, 14), brick, x, 2.5, z); add(new THREE.CylinderGeometry(2.9, 2.9, 0.5, 14), pale, x, 10.8, z); for (let i = 0; i < 8; i++) add(new THREE.BoxGeometry(0.9, 1, 0.9), brick, x + Math.cos(i * 0.785) * 2.3, 11.5, z + Math.sin(i * 0.785) * 2.3); }
  return g;
}

/** The Prairie School: single-storey red brick in circles and arcs under flat, wood-trimmed roofs. */
const SCHOOL = corners([9,-67,16,-67,22,-65,56,-46,60,-40,62,-34,63,-26,61,-21,58,-15,53,-11,46,-7,44,1,38,9,34,12,29,15,27,18,26,23,25,29,24,33,21,37,19,41,15,45,9,48,3,49,-2,57,-9,53,-25,81,-42,71,-38,63,-51,56,-51,53,-53,50,-43,32,-35,37,-31,30,-33,25,-34,20,-33,14,-33,10,-31,7,-29,3,-26,0,-22,-2,-18,-5,-19,-8,-19,-12,-19,-17,-19,-21,-17,-26,-15,-30,-12,-33,-9,-35,-10,-43,-11,-48,-9,-52,-8,-56,-5,-60,-1,-64,3,-66]);
function prairieSchool() {
  const g = new THREE.Group(), add = builder(g), brick = mat(0x9c4530), glass = mat(0x45606b), wood = mat(0x7a5233), roof = mat(0xb9b3a6);
  add(block(SCHOOL, 10.4, -6), brick); add(block(SCHOOL, 0.55, 4.4, 1.025), wood); add(block(SCHOOL, 0.15, 4.95, 1.015), roof); add(block(SCHOOL, 2.6, 5, 0.42), brick); add(block(SCHOOL, 0.4, 7.6, 0.45), wood);
  along(SCHOOL, 3.2, (x, z, a, w) => { const p = add(new THREE.BoxGeometry(w * 0.8, 1.5, 0.4), glass, x, 2.5, z); p.rotation.y = a; });
  return g;
}

/** Eagle Tower (2021): 60 ft to the deck, with the mapped canopy walk climbing round to the top. */
const WALK = [[14,47],[17,79],[20,108],[20,118],[16,125],[10,130],[1,130],[-10,129],[-21,124],[-27,119],[-31,112],[-35,103],[-38,87],[-39,71],[-39,64],[-37,59],[-24,41],[-13,23],[-4,6]];
function eagleTower() {
  const g = new THREE.Group(), add = builder(g), wood = mat(0xa9825a), dark = mat(0x6e5238), H = 18.3;
  const beam = (A, B, r, m = wood) => { const p = new THREE.Vector3(...A), d = new THREE.Vector3(...B).sub(p), o = add(new THREE.CylinderGeometry(r, r, d.length(), 5), m); o.position.copy(p).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
  const post = [[-4, -4], [4, -4], [4, 4], [-4, 4]];
  post.forEach(([x, z], i) => { const [u, w] = post[(i + 1) % 4]; beam([x, -8, z], [x, H + 1.1, z], 0.28, dark); for (let y = 0; y < H; y += H / 3) { beam([x, y, z], [u, y + H / 3, w], 0.12); beam([u, y, w], [x, y + H / 3, z], 0.12); beam([x, y + H / 3, z], [u, y + H / 3, w], 0.18, dark); } beam([x, H + 1.1, z], [u, H + 1.1, w], 0.07); beam([x, H + 0.6, z], [u, H + 0.6, w], 0.04); });
  for (const y of [H / 3, (2 * H) / 3, H]) add(new THREE.BoxGeometry(9, 0.25, 9), wood, 0, y, 0);
  const long = WALK.map((p, i) => (i ? Math.hypot(p[0] - WALK[i - 1][0], p[1] - WALK[i - 1][1]) : 0)), all = long.reduce((a, b) => a + b, 0); let run = 0;
  WALK.forEach(([x, z], i) => {
    if (!i) return; const [u, w] = WALK[i - 1], y0 = (H * run) / all; run += long[i]; const y1 = (H * run) / all, d = Math.hypot(x - u, z - w), nx = (-(z - w) / d) * 1.1, nz = ((x - u) / d) * 1.1;
    const deck = add(new THREE.BoxGeometry(2.4, 0.22, Math.hypot(d, y1 - y0) + 0.5), wood, (x + u) / 2, (y0 + y1) / 2, (z + w) / 2); deck.rotation.order = 'YXZ'; deck.rotation.set(-Math.atan2(y1 - y0, d), Math.atan2(x - u, z - w), 0);
    for (const s of [-1, 1]) { beam([u + nx * s, y0 + 1.1, w + nz * s], [x + nx * s, y1 + 1.1, z + nz * s], 0.05); beam([x + nx * s, -8, z + nz * s], [x + nx * s, y1 + 1.1, z + nz * s], 0.14, dark); }
  });
  return g;
}

/** Mapped buildings lying wholly within `keepOff` metres are parts of the landmark itself. */
export const LANDMARKS = [
  { name: 'Wind Point Lighthouse, Wisconsin', lat: 42.7811, lon: -87.7583, height: 33, make: () => makeLighthouse(33) },
  { name: 'Fond du Lac Lighthouse, Wisconsin', lat: 43.79773, lon: -88.4374, height: 17, make: makeFondDuLac },
  { name: 'Eagle Bluff Lighthouse, Wisconsin', lat: 45.168691, lon: -87.236612, height: 13, make: () => merged(eagleBluff()), keepOff: 9 },
  { name: 'Milwaukee Art Museum', lat: 43.03928, lon: -87.89704, height: 50, make: () => merged(artMuseum(), 3000), keepOff: 26 },
  { name: 'American Family Field, Milwaukee', lat: 43.028461, lon: -87.971547, height: 100, within: 560, make: () => merged(ballpark(), 4200), keepOff: 172, base: BOWL, lots: LOTS.map((l) => Array.from({ length: l.length / 2 }, (_, i) => [l[i * 2], l[i * 2 + 1]])), open: 520 },
  { name: 'Festival Hall, Racine', lat: 42.728461, lon: -87.780359, height: 11, make: () => merged(festivalHall(), 3000), keepOff: 44, base: HALL },
  { name: 'Vanishing Kingdom, Racine Zoo', lat: 42.749314, lon: -87.783965, height: 11, within: 300, make: () => merged(kingdom(), 3000), keepOff: 26, base: KINGDOM },
  { name: 'The Prairie School, Wind Point', lat: 42.774118, lon: -87.775728, height: 8, within: 330, make: () => merged(prairieSchool(), 3000), keepOff: 88, base: SCHOOL },
  { name: 'Eagle Tower, Peninsula State Park', lat: 45.162806, lon: -87.197988, height: 19, within: 700, make: () => merged(eagleTower(), 3000), keepOff: 12 },
  ...SIGHTS,
];

/** One mesh for a whole model. `floors`: metres between rows of windows. `seen`: how far off it still stands out, where the haze has long hidden the land. */
export function merged(group, seen, floors) {
  group.updateMatrixWorld(true); const flat = new THREE.Group(), list = []; group.traverse((o) => { if (o.isMesh) list.push(o); });
  for (const o of list) { const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry); geo.deleteAttribute('uv'); const m = new THREE.Mesh(geo, o.material); o.matrixWorld.decompose(m.position, m.quaternion, m.scale); flat.add(m); }
  bake(flat); for (const m of flat.children) m.receiveShadow = true;
  if (seen) for (const m of flat.children) {
    m.material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = position.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
        .replace('#include <fog_fragment>', `${floors ? `float row = vUp / ${floors.toFixed(2)}, blur = fwidth(row); gl_FragColor.rgb *= mix(0.72 + 0.28 * smoothstep(0.4, 0.4 + blur + 0.02, abs(fract(row) - 0.5) * 2.0), 0.86, min(1.0, blur * 1.6));` : ''} float air = 1.0 - exp(-vFogDepth / ${seen.toFixed(1)}); gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, mix(min(1.0, smoothstep(fogNear, fogFar, vFogDepth)), air, smoothstep(-2.0, 12.0, vUp)));`);
    };
    m.material.customProgramCacheKey = () => `landmark${seen}${floors ?? ''}`;
  }
  return flat;
}
