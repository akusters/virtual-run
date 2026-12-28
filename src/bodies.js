// Real human bodies (MakeHuman, CC0) drawn as instanced, skinned meshes: one draw per body shape, however many people wear it.
import * as THREE from 'three';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';
import packed from './assets/people.bin?url';
import hairSheet from './assets/hair.webp?url';

const SKINS = import.meta.glob('./assets/*_*.webp', { query: '?url', import: 'default', eager: true });
const BONES = 14, FIRST = BONES * 3, WIDE = FIRST + 12, SLOT = 512;
export const CROWD = 96;

const COMMON = `
  uniform highp sampler2D rows;
  vec4 row(int i, int r) { return texelFetch(rows, ivec2(i, r), 0); }
`;
const VERTEX = `${COMMON}
  attribute vec4 aB; attribute vec4 aW; attribute float aR; attribute vec2 aC; attribute float aRow;
  flat varying int vRow; flat varying int vR; varying vec3 vRest; varying vec2 vC; varying vec2 vU; varying vec3 vRn;
  void dress(out vec3 p, out vec3 n) {
    int r = int(aRow + 0.5), part = int(aR + 0.5); vRow = r; vR = part; vRest = position; vC = aC; vU = uv; vRn = normal;
    vec3 q = position; vec4 cap = row(${FIRST + 5}, r), face = row(${FIRST + 10}, r), frame = row(${FIRST + 11}, r);
    n = normal;
    if (part == 2) q += normal * row(${FIRST + 2}, r).a * smoothstep(0.02, 0.4, aC.y);
    bool gone = part == 6 && row(${FIRST + 3}, r).a < 0.5 || part == 7 && cap.a == 0.0 || part == 8 && row(${FIRST + 6}, r).a < 0.5 || part == 9 && row(${FIRST + 7}, r).a < 0.5;
    if (part == 7 && uv.x > 0.5 && cap.a < 0.0) { q.z = 2.0 * frame.w - q.z - 0.012; q.y -= 0.022; n.z = -n.z; }
    vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0);
    for (int i = 0; i < 4; i++) { int k = int(aB[i] + 0.5) * 3; a += row(k, r) * aW[i]; b += row(k + 1, r) * aW[i]; c += row(k + 2, r) * aW[i]; }
    vec4 h = vec4(q, 1.0); p = vec3(dot(a, h), dot(b, h), dot(c, h)); n = normalize(vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n)));
    if (gone) p = vec3(a.w, b.w, c.w) * 0.0;
  }
`;
const FRAGMENT = `${COMMON}
  uniform sampler2D skins, hairs, bibs;
  flat varying int vRow; flat varying int vR; varying vec3 vRest; varying vec2 vC; varying vec2 vU; varying vec3 vRn;
  vec4 wear(int i) { return row(${FIRST} + i, vRow); }
  float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
  /** Is this spot under the shirt, by at least m metres? */
  bool shirt(float m) {
    float sleeve = wear(0).a; vec4 face = wear(10), frame = wear(11); float x = abs(vRest.x);
    float scoop = (sleeve < 0.1 ? 0.075 : 0.03) * (vRn.z > 0.0 ? 1.0 : 0.35) * (1.0 - smoothstep(0.03, 0.1, x));
    if (vRest.y > face.z + 0.018 - scoop - m || vC.x < 0.3 && vRest.y < frame.z - 0.035 + m) return false;
    if (sleeve < 0.1) return !(vRest.y > frame.y - 0.135 + m && x > frame.x - 0.012 - m - 0.03 * smoothstep(-0.1, 0.03, vRest.y - frame.y) + 0.03 * smoothstep(-0.075, -0.135, vRest.y - frame.y)) && (vRest.y > frame.y - 0.06 || vC.x < -0.55 - m * 6.0);
    return vC.x < sleeve - m;
  }
  bool shorts(float m) { return vRest.y < wear(11).z + 0.1 - m && vC.y < wear(1).a - m * 1.4 && vC.x < -0.5; }
  /** The edge of a cap, higher over the forehead than at the nape. */
  float brim() { vec4 f = wear(10); return f.x + f.w * (0.36 + 0.28 * (vRest.z - f.y + 0.09) / 0.18); }
  void hide() {
    bool cap = wear(10).w > 0.0;
    if (vR == 7 && vU.x < 0.5 && vRest.y < brim()) discard;
    if (vR == 0 && (shirt(0.03) || shorts(0.03) || cap && vRest.y > brim() + 0.015 || wear(7).a > 0.5 && vRest.y > wear(10).x + 0.075)) discard;
    if (vR == 1 && !shirt(0.0)) discard;
    if (vR == 2 && (vC.y > wear(1).a || vRest.y > wear(11).z + 0.03)) discard;
    if (vR == 6 && (texture2D(hairs, vU).a < 0.42 || cap && vRest.y > brim() + 0.006)) discard;
  }
  vec3 cloth(vec3 c) { float f = grain(vRest.xy * vec2(26.0, 13.0) + vRest.z * 17.0) * 0.6 + grain(vRest.xy * vec2(60.0, 34.0) - vRest.z * 40.0) * 0.4; return c * (0.8 + 0.3 * f); }
  vec3 looks() {
    if (vR == 1) {
      vec4 t = wear(0); vec3 c = cloth(t.rgb); vec4 frame = wear(11); float mark = wear(8).a, bib = mod(mark, 100.0);
      if (mark > 99.5) { // stars and stripes
        bool blue = vRest.y > mix(frame.y, frame.z, 0.36) && vRest.x > 0.0 && vC.x < 0.0 || vC.x > 0.0 && vRest.x > 0.0;
        vec2 s = fract(vec2(vRest.x * 26.0 + step(0.5, fract(vRest.y * 14.0)) * 0.5, vRest.y * 28.0)) - 0.5;
        c = cloth(blue ? (length(s) < 0.22 ? vec3(0.92) : vec3(0.03, 0.06, 0.24)) : fract(vRest.y * 13.0) < 0.5 ? vec3(0.62, 0.03, 0.05) : vec3(0.9, 0.89, 0.86));
      }
      if (vC.x < -0.9 && vRest.y < frame.y - 0.15 && vRn.z < 0.35 && vRn.z > -0.2 && t.a < 0.9) c *= 0.72; // side panels
      vec2 b = vec2(vRest.x / 0.2 + 0.5, (vRest.y - mix(frame.y, frame.z, 0.62)) / 0.15 + 0.5);
      if (bib > 0.5 && vRn.z > 0.2 && all(greaterThan(b, vec2(0.0))) && all(lessThan(b, vec2(1.0)))) { float k = bib - 1.0; return texture2D(bibs, (vec2(mod(k, 8.0), 7.0 - floor(k / 8.0)) + b) / 8.0).rgb; }
      return c;
    }
    if (vR == 2) return cloth(wear(1).rgb) * (wear(2).a > 0.0 ? 1.0 : 0.95);
    if (vR == 3) { vec3 c = wear(2).rgb; float g = grain(vRest.zy * 260.0); return c * (0.78 + 0.35 * g); }
    if (vR == 4) return vRest.y < 0.004 || vRn.y < -0.6 ? wear(8).rgb : vec3(0.9);
    if (vR == 5) { vec4 f = wear(10); vec2 e = vec2(abs(vRest.x) - wear(9).a, vRest.y - f.x); float r = length(e); return r < 0.0028 ? vec3(0.01) : r < 0.0062 ? vec3(0.12, 0.075, 0.045) : vec3(0.62, 0.6, 0.57); }
    if (vR == 6) return wear(3).rgb * texture2D(hairs, vU).r * 1.25;
    if (vR == 7) return cloth(wear(5).rgb);
    if (vR == 8) return mix(vec3(0.012, 0.014, 0.018), vec3(0.1, 0.13, 0.17), smoothstep(0.35, 0.0, abs(vRn.x - 0.35)));
    if (vR == 9) return cloth(wear(7).rgb);
    vec4 more = wear(9); vec4 sock = wear(4);
    if (vC.y > sock.a) return cloth(sock.rgb) * (more.y > 0.5 && fract((vC.y - sock.a) * 26.0) > 0.5 && vC.y < sock.a + 0.08 ? vec3(0.16, 0.22, 0.6) : vec3(1.0));
    if (more.y > 0.5 && vC.y > 0.6 && vC.y < 0.88) return cloth(vec3(0.02, 0.022, 0.026));
    vec3 s = texture2D(skins, vU).rgb * wear(6).rgb;
    vec4 f = wear(10);
    if (more.x > 0.0 && vRest.y < f.x + 0.004 && vRest.y > f.x - 0.13 && vRest.z > f.y - 0.085) {
      float d = f.x - vRest.y, x = abs(vRest.x), edge = max(smoothstep(0.045, 0.062, d - x * 0.1), smoothstep(0.042, 0.06, x) * smoothstep(0.01, 0.05, d)), lips = 1.0 - smoothstep(0.7, 1.05, length(vec2(x / 0.027, (d - 0.071) / 0.011)));
      s = mix(s, wear(3).rgb * (0.55 + 0.7 * grain(vRest.xy * 900.0)), more.x * smoothstep(f.y - 0.085, f.y - 0.045, vRest.z) * edge * (1.0 - lips) * (1.0 - smoothstep(0.1, 0.125, d)));
    }
    return s;
  }
`;

function adapt(material, shared, colours) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`).replace('#include <beginnormal_vertex>', 'vec3 dressed, objectNormal; dress(dressed, objectNormal);')
      .replace('#include <begin_vertex>', colours ? 'vec3 transformed = dressed;' : 'vec3 transformed, unusedNormal; dress(transformed, unusedNormal);');
    if (!colours) s.vertexShader = s.vertexShader.replace('vec3 dressed, objectNormal; dress(dressed, objectNormal);', '#include <beginnormal_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT}`).replace('#include <map_fragment>', colours ? 'hide(); diffuseColor.rgb = looks();' : 'hide();');
  };
  material.customProgramCacheKey = () => `body${colours}`;
  return material;
}

function numbers() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 768; const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 64; i++) {
    const x = (i % 8) * 128, y = Math.floor(i / 8) * 96;
    g.fillStyle = '#f6f6f2'; g.fillRect(x, y, 128, 96); g.fillStyle = '#1f5f8b'; g.fillRect(x, y, 128, 20);
    g.fillStyle = '#16191d'; g.font = '700 62px "Barlow Condensed", sans-serif'; g.fillText(String(101 + ((i * 397) % 1890)), x + 64, y + 60, 118);
    g.fillStyle = '#777'; for (const [a, b] of [[5, 5], [120, 5], [5, 88], [120, 88]]) g.fillRect(x + a, y + b, 3, 3);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const picture = (url) => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => fail(new Error('A picture of the runners did not load.')); i.src = url; });

export class Bodies {
  constructor(group) {
    this.group = group; this.folk = {}; this.used = 0;
    this.data = new Float32Array(WIDE * CROWD * 4);
    this.rows = new THREE.DataTexture(this.data, WIDE, CROWD, THREE.RGBAFormat, THREE.FloatType);
    this.sheet = document.createElement('canvas'); this.sheet.width = this.sheet.height = SLOT * 4;
    const skins = new THREE.CanvasTexture(this.sheet); skins.colorSpace = THREE.SRGBColorSpace; skins.anisotropy = 4;
    const blank = document.createElement('canvas'); blank.width = blank.height = 1; const hairs = new THREE.CanvasTexture(blank);
    this.shared = { rows: { value: this.rows }, skins: { value: skins }, hairs: { value: hairs }, bibs: { value: null } };
    this.material = adapt(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), this.shared, true);
    this.depth = adapt(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), this.shared, false);
    this.ready = this.open();
  }

  async open() {
    const raw = gunzipSync(new Uint8Array(await (await fetch(packed)).arrayBuffer())), size = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
    const meta = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + size))), body = raw.slice(4 + size).buffer;
    const names = [...new Set(Object.values(meta.folk).map((f) => f.skin))]; this.rig = meta.rig;
    this.shared.bibs.value = numbers();
    const [hair, ...skins] = await Promise.all([picture(hairSheet), ...names.map((n) => picture(SKINS[`./assets/${n}.webp`]))]);
    const g = this.sheet.getContext('2d', { willReadFrequently: true });
    const tone = skins.map((im, i) => { const x = (i % 4) * SLOT, y = Math.floor(i / 4) * SLOT; g.drawImage(im, x, y, SLOT, SLOT); const d = g.getImageData(x + SLOT * 0.36, y + SLOT * 0.3, 40, 40).data, s = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) for (let c = 0; c < 3; c++) s[c] += d[k + c] / (d.length / 4) / 255; return new THREE.Color().setRGB(...s, THREE.SRGBColorSpace); });
    this.shared.skins.value.needsUpdate = true;
    const h = new THREE.Texture(hair); h.colorSpace = THREE.SRGBColorSpace; h.anisotropy = 4; h.needsUpdate = true; this.shared.hairs.value = h;
    for (const [name, f] of Object.entries(meta.folk)) {
      const geo = new THREE.InstancedBufferGeometry(), slot = names.indexOf(f.skin), take = (Kind, at, n) => new Kind(body, at, n);
      const P = Float32Array.from(take(Int16Array, f.P, f.n * 3), (v) => v / 10000), R = take(Uint8Array, f.R, f.n), U = Float32Array.from(take(Uint16Array, f.UV, f.n * 2), (v) => v / 65535);
      for (let i = 0; i < f.n; i++) if (R[i] === 0) { U[i * 2] = (U[i * 2] + (slot % 4)) / 4; U[i * 2 + 1] = (U[i * 2 + 1] + 3 - Math.floor(slot / 4)) / 4; }
      const set = (key, array, n, norm = false, Attr = THREE.BufferAttribute) => geo.setAttribute(key, new Attr(array, n, norm));
      set('position', P, 3); set('normal', take(Int8Array, f.N, f.n * 3), 3, true); set('uv', U, 2);
      set('aB', take(Uint8Array, f.WB, f.n * 4), 4); set('aW', take(Uint8Array, f.WV, f.n * 4), 4, true); set('aR', R, 1);
      set('aC', Float32Array.from(take(Int8Array, f.C, f.n * 2), (v) => v / 80), 2);
      const level = (g, at, tris, casts = true, material = this.material) => { // the same points, joined by all the triangles or by a few
        const rows = new THREE.InstancedBufferAttribute(new Float32Array(CROWD), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', rows);
        g.setIndex(new THREE.BufferAttribute(take(Uint16Array, at, tris * 3), 1)); g.instanceCount = 0;
        const mesh = new THREE.Mesh(g, material); mesh.customDepthMaterial = this.depth; mesh.frustumCulled = false; mesh.castShadow = casts; mesh.receiveShadow = true; mesh.visible = false;
        this.group.add(mesh); return { geo: g, rows, mesh };
      };
      const plain = new THREE.InstancedBufferGeometry(), shade = new THREE.InstancedBufferGeometry(); for (const [k, a] of Object.entries(geo.attributes)) { plain.setAttribute(k, a); shade.setAttribute(k, a); }
      this.unseen ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // the light body also casts the shadow of the full one
      this.folk[name] = { name, geo, levels: [level(geo, f.I, f.tris, false), level(plain, f.L, f.few), level(shade, f.L, f.few, true, this.unseen)], joints: f.joints, tone: tone[slot], female: f.sex === 'female', top: f.joints.top[1] };
    }
    this.loaded = true;
  }

  clear() { this.used = 0; for (const f of Object.values(this.folk)) for (const l of f.levels) l.geo.instanceCount = 0; }

  /** One person: `bones` are world matrices in rig order, already undoing the rest pose. */
  add(f, bones, wear, far = false) {
    if (this.used >= CROWD) return;
    const r = this.used++, d = this.data; let o = r * WIDE * 4;
    for (const m of bones) { const e = m.elements; for (let i = 0; i < 3; i++) { d[o++] = e[i]; d[o++] = e[4 + i]; d[o++] = e[8 + i]; d[o++] = e[12 + i]; } }
    for (const v of wear) d[o++] = v;
    for (const l of far ? [f.levels[1]] : [f.levels[0], f.levels[2]]) l.rows.array[l.geo.instanceCount++] = r;
  }

  finish() {
    if (this.used) this.rows.needsUpdate = true;
    for (const f of Object.values(this.folk)) for (const l of f.levels) { l.mesh.visible = l.geo.instanceCount > 0; if (l.mesh.visible) l.rows.needsUpdate = true; }
  }
}
