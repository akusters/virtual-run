// Textures and models, all generated in code so the app stays a single file.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable layered noise, 0..1, as a size*size array. */
function noise(size, base, octaves, seed) {
  const out = new Float32Array(size * size), r = rng(seed);
  let amp = 1, total = 0;
  for (let o = 0, n = base; o < octaves; o++, n *= 2, amp *= 0.55) {
    const g = Float32Array.from({ length: n * n }, r);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * n, v = (y / size) * n, i = Math.floor(u), j = Math.floor(v);
      let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
      const p = (k, l) => g[((j + l) % n) * n + ((i + k) % n)];
      out[y * size + x] += amp * ((p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - b) + (p(0, 1) * (1 - a) + p(1, 1) * a) * b);
    }
    total += amp;
  }
  return out.map((v) => v / total);
}

function canvas(size, draw, { repeat = true, h = size } = {}) {
  const c = document.createElement('canvas'); c.width = size; c.height = h;
  draw(c.getContext('2d'), size, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function pixels(g, size, fn) {
  const im = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { const c = fn(i); im.data.set([c[0], c[1], c[2], 255], i * 4); }
  g.putImageData(im, 0, 0);
}

export function makeTextures() {
  const r = rng(7);
  return {
    // Light and nearly neutral: tinted by the ground's own colours.
    grass: canvas(512, (g, s) => {
      const a = noise(s, 8, 6, 1), b = noise(s, 64, 3, 2);
      pixels(g, s, (i) => { const v = 120 + a[i] * 90 + b[i] * 60; return [v * 0.98, v, v * 0.86]; });
      for (let i = 0; i < 9000; i++) {
        const x = r() * s, y = r() * s, l = 4 + r() * 9, d = r() * 6.28, v = r();
        g.strokeStyle = v > 0.5 ? `rgb(250 255 215 / ${0.1 + r() * 0.2})` : `rgb(50 62 30 / ${0.1 + r() * 0.24})`;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(d) * l, y + Math.sin(d) * l); g.stroke();
      }
    }),
    asphalt: canvas(512, (g, s) => {
      const a = noise(s, 4, 4, 3), b = noise(s, 128, 2, 4);
      pixels(g, s, (i) => { const v = 112 + a[i] * 14 + (b[i] - 0.5) * 64; return [v, v, v * 1.02]; });
      for (let i = 0; i < 2600; i++) { g.fillStyle = r() > 0.5 ? 'rgb(190 188 180 / .28)' : 'rgb(25 26 28 / .3)'; g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2); }
      g.lineWidth = 1.6; g.strokeStyle = 'rgb(32 33 36 / .6)';
      for (let k = 0; k < 3; k++) { // tar-sealed cracks
        let x = r() * s, y = r() * s; g.beginPath(); g.moveTo(x, y);
        for (let i = 0; i < 26; i++) { x += (r() - 0.5) * 24; y += r() * 14; g.lineTo(x, y); }
        g.stroke();
      }
    }),
    gravel: canvas(256, (g, s) => {
      const a = noise(s, 64, 2, 5), b = noise(s, 8, 3, 6);
      pixels(g, s, (i) => { const v = 80 + a[i] * 90 + b[i] * 40; return [v, v * 0.95, v * 0.84]; });
    }),
    leaves: canvas(256, (g, s) => {
      for (let i = 0; i < 330; i++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * s * 0.42, v = 0.55 + r() * 0.45;
        g.save(); g.translate(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d); g.rotate(r() * 6.28);
        g.fillStyle = `rgb(${(205 + r() * 45) * v} ${235 * v} ${150 * v})`;
        g.beginPath(); g.ellipse(0, 0, 5 + r() * 5, 2.6 + r() * 2.6, 0, 0, 7); g.fill(); g.restore();
      }
    }, { repeat: false }),
    needles: canvas(256, (g, s) => {
      g.lineCap = 'round';
      const twig = (x, y, a, l) => {
        for (let k = 0; k < l; k += 2.2) for (const side of [-1, 1]) {
          const px = x + Math.cos(a) * k, py = y + Math.sin(a) * k, b = a + side * (0.6 + r() * 0.5), n = 9 + r() * 9, v = 0.55 + r() * 0.45;
          g.strokeStyle = `rgb(${190 * v} ${225 * v} ${185 * v})`; g.lineWidth = 1.7;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke();
        }
      };
      twig(s / 2, 4, Math.PI / 2, s - 26);
      for (let k = 0; k < 11; k++) for (const side of [-1, 1]) twig(s / 2, 10 + k * 19, Math.PI / 2 - side * 0.85, Math.min(s * 0.42, 34 + k * 8));
    }, { repeat: false }),
    tuft: canvas(128, (g, s) => {
      for (let i = 0; i < 46; i++) {
        const x = s * (0.12 + r() * 0.76), h = s * (0.35 + r() * 0.6), bend = (r() - 0.5) * 34, v = 0.6 + r() * 0.4;
        g.fillStyle = `rgb(${225 * v} ${240 * v} ${165 * v})`;
        g.beginPath(); g.moveTo(x - 2, s); g.quadraticCurveTo(x + bend * 0.3, s - h * 0.6, x + bend, s - h); g.quadraticCurveTo(x + bend * 0.3 + 3, s - h * 0.5, x + 2.4, s); g.fill();
      }
    }, { repeat: false }),
    bark: canvas(128, (g, s) => {
      const a = noise(s, 16, 3, 8);
      pixels(g, s, (i) => { const v = 60 + a[Math.floor(i / s) * 0 + (i % s) + Math.floor(i / s / 6) * s] * 130; return [v, v * 0.88, v * 0.76]; });
    }),
    // One tile is one window bay on one storey.
    siding: canvas(256, (g, s) => {
      g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 12) { g.fillStyle = 'rgb(60 60 60 / .28)'; g.fillRect(0, y, s, 1.6); g.fillStyle = 'rgb(255 255 255 / .5)'; g.fillRect(0, y + 1.6, s, 1.5); }
      sash(g, s, 84, 62, 88, 116, '#ffffff');
    }),
    brick: canvas(256, (g, s) => {
      g.fillStyle = '#d6cfc6'; g.fillRect(0, 0, s, s);
      for (let y = 0, k = 0; y < s; y += 8, k++) for (let x = -16 + (k % 2) * 8; x < s; x += 16) {
        const v = 200 + r() * 45; g.fillStyle = `rgb(${v} ${v * 0.95} ${v * 0.9})`; g.fillRect(x + 1, y + 1, 14.5, 6.6);
      }
      sash(g, s, 58, 54, 140, 134, '#4a4d50');
    }),
    shingle: canvas(256, (g, s) => {
      for (let y = 0, k = 0; y < s; y += 16, k++) for (let x = -16 + (k % 2) * 12; x < s; x += 24) {
        const v = 135 + r() * 80; g.fillStyle = `rgb(${v} ${v} ${v})`; g.fillRect(x, y, 24, 16);
        g.fillStyle = 'rgb(0 0 0 / .42)'; g.fillRect(x, y + 13.6, 24, 2.4); g.fillRect(x, y, 1.2, 16);
      }
    }),
  };
}

function sash(g, s, x, y, w, h, frame) {
  g.fillStyle = 'rgb(0 0 0 / .25)'; g.fillRect(x - 7, y - 5, w + 16, h + 17);
  g.fillStyle = frame; g.fillRect(x - 8, y - 8, w + 16, h + 16);
  const k = g.createLinearGradient(x, y, x + w * 0.5, y + h);
  k.addColorStop(0, '#7f98a6'); k.addColorStop(0.45, '#3a4a55'); k.addColorStop(1, '#222c34');
  g.fillStyle = k; g.fillRect(x, y, w, h);
  g.fillStyle = frame; g.fillRect(x, y + h / 2 - 3, w, 6); g.fillRect(x + w / 2 - 2, y, 4, h);
}

/* ---------- plants ---------- */

function paint(geo, fn) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.set(fn(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo.index ? geo.toNonIndexed() : geo;
}

function limb(from, to, r0, r1) {
  const d = to.clone().sub(from), g = new THREE.CylinderGeometry(r1, r0, d.length(), 6, 1, true);
  g.translate(0, d.length() / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate(from.x, from.y, from.z), () => [1, 1, 1]);
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function broadleaf(seed, height, spread, tone) {
  const r = rng(seed), wood = [], cards = [], cy = height * 0.63, ry = height * 0.37;
  wood.push(limb(V(0, -0.3, 0), V(0.1, height * 0.62, 0.05), height * 0.034, height * 0.014));
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + r(), y = height * (0.28 + i * 0.05);
    wood.push(limb(V(0, y, 0), V(Math.cos(a) * spread * 0.62, y + height * (0.16 + r() * 0.12), Math.sin(a) * spread * 0.62), height * 0.012, 0.03));
  }
  // Leaf clusters sit in a few overlapping crowns, so the outline is lumpy like a real tree.
  const crowns = Array.from({ length: 6 }, (_, i) => { const a = i * 1.05 * 2 + r(); return V(Math.cos(a) * spread * 0.45, cy + (r() - 0.42) * ry * 1.05, Math.sin(a) * spread * 0.45); });
  crowns.push(V(0, cy + ry * 0.45, 0));
  for (let i = 0; i < 100; i++) {
    const n = V(r() - 0.5, r() - 0.42, r() - 0.5).normalize(), c = crowns[i % crowns.length], q = spread * 0.52 * (0.55 + r() * 0.45);
    const p = c.clone().addScaledVector(n, q), size = spread * (0.42 + r() * 0.2);
    const g = new THREE.PlaneGeometry(size, size);
    g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 2, r() * 6.28, r() * 6.28))).translate(p.x, p.y, p.z);
    const out = p.clone().sub(V(0, cy - ry * 0.35, 0)), depth = Math.min(1, out.length() / (spread * 0.95));
    const lit = 0.38 + 0.62 * depth * (0.72 + 0.28 * Math.max(0, out.y / ry)), warm = r() * 0.12;
    paintCard(cards, g, out.normalize(), [tone[0] * lit * (1 + warm), tone[1] * lit, tone[2] * lit]);
  }
  return { wood: mergeGeometries(wood), leaf: mergeGeometries(cards), height: height * 1.12, width: spread * 2.6, tex: 'leaves' };
}

function paintCard(list, g, normal, color) {
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, normal.x, normal.y, normal.z);
  list.push(paint(g, () => color));
}

function conifer(seed, height, spread, tone) {
  const r = rng(seed), cards = [];
  const wood = [limb(V(0, -0.3, 0), V(0, height * 0.94, 0), height * 0.022, 0.02)];
  const tiers = 15;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y = height * (0.1 + 0.86 * k), len = spread * (1 - k) ** 0.85 + 0.3, count = 8 - Math.floor(k * 3);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 6.28 + t * 1.3 + r() * 0.4, l = len * (0.8 + r() * 0.35);
      const g = new THREE.PlaneGeometry(l * 0.95, l * 1.12).rotateZ(Math.PI).translate(0, l * 0.54, 0).rotateY(r() * 0.5 - 0.25);
      g.rotateX(Math.PI / 2 + 0.3 - k * 0.55).rotateY(a).translate(0, y, 0);
      const lit = 0.55 + 0.45 * k + (r() - 0.5) * 0.18;
      paintCard(cards, g, V(Math.sin(a), 0.75, Math.cos(a)).normalize(), tone.map((c) => c * lit));
    }
  }
  return { wood: mergeGeometries(wood), leaf: mergeGeometries(cards), height: height * 1.04, width: spread * 2.5, tex: 'needles' };
}

function bush(seed, tone) {
  const r = rng(seed), cards = [];
  for (let i = 0; i < 26; i++) {
    const p = V((r() - 0.5) * 1.7, 0.25 + r() * 0.75, (r() - 0.5) * 1.7), g = new THREE.PlaneGeometry(1.05, 1.05);
    g.rotateZ(r() * 6).rotateY(r() * 6).translate(p.x, p.y, p.z);
    const lit = 0.45 + p.y * 0.5;
    paintCard(cards, g, p.clone().setY(p.y + 0.3).normalize(), tone.map((c) => c * lit));
  }
  return { wood: limb(V(0, -0.2, 0), V(0, 0.5, 0), 0.05, 0.03), leaf: mergeGeometries(cards), height: 1.7, width: 2.8, tex: 'leaves' };
}

/** Keep the leaf's outward normal on both faces, so the backs of cards are not black. */
export function leafMaterial(map, extra = {}) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42, ...extra });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); };
  return m;
}

export function makePlants(renderer, tex, light) {
  const barkMat = new THREE.MeshLambertMaterial({ map: tex.bark, vertexColors: true });
  const leaf = { leaves: leafMaterial(tex.leaves), needles: leafMaterial(tex.needles) };
  const models = [
    broadleaf(11, 9.5, 3.6, [0.42, 0.52, 0.26]), broadleaf(23, 12.5, 4.2, [0.36, 0.48, 0.24]), broadleaf(37, 7.2, 2.7, [0.52, 0.56, 0.27]),
    conifer(5, 11.5, 2.6, [0.27, 0.4, 0.3]), bush(9, [0.44, 0.52, 0.28]),
  ];
  return models.map((m) => {
    const mats = [[m.wood, barkMat], [m.leaf, leaf[m.tex]]];
    return { near: mats, far: impostor(renderer, m, mats, light), height: m.height };
  });
}

/** A picture of the plant on two crossed cards, for the hundreds of trees far away. */
function impostor(renderer, m, mats, light) {
  const scene = new THREE.Scene(); scene.add(light.clone(), light.sky.clone());
  for (const [g, mat] of mats) scene.add(new THREE.Mesh(g, mat));
  const w = m.width / 2, cam = new THREE.OrthographicCamera(-w, w, m.height, 0, 0.1, 100);
  cam.position.set(0, 0, 40);
  const target = new THREE.WebGLRenderTarget(256, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const old = renderer.getClearAlpha(); renderer.setClearAlpha(0);
  renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam);
  renderer.setRenderTarget(null); renderer.setClearAlpha(old);
  const a = new THREE.PlaneGeometry(m.width, m.height).translate(0, m.height / 2, 0);
  const mat = new THREE.MeshBasicMaterial({ map: target.texture, side: THREE.DoubleSide, alphaTest: 0.35 });
  // Undo the darkening where leaf edges were averaged with empty background.
  mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 t = texture2D(map, vMapUv); diffuseColor *= vec4(t.rgb / max(t.a, 0.05), t.a);'); };
  return [[mergeGeometries([a, a.clone().rotateY(Math.PI / 2)]), mat]];
}

export function tuftModel(tex) {
  const cards = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(0.62, 0.34).translate(0, 0.15, 0).rotateY((i * Math.PI) / 3);
    const n = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
    cards.push(paint(g, (x, y) => { const v = y > 0.1 ? 1 : 0.62; return [v, v, v]; }));
  }
  return [mergeGeometries(cards), leafMaterial(tex.tuft, { alphaTest: 0.5 })];
}

/* ---------- sky ---------- */

export function makeSky(sun, horizon) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { sun: { value: sun }, horizon: { value: new THREE.Color(horizon) }, haze: { value: new THREE.Vector3((horizon >> 16) / 255, ((horizon >> 8) & 255) / 255, (horizon & 255) / 255) }, time: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); }',
    fragmentShader: `
      varying vec3 d; uniform vec3 sun, horizon, haze; uniform float time;
      float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<6;i++){ v += a*n(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= 0.5; } return v; }
      void main(){
        vec3 v = normalize(d); float up = max(v.y, 0.0);
        vec3 c = mix(horizon, vec3(0.05, 0.19, 0.55), pow(up, 0.5));
        float s = max(dot(v, sun), 0.0);
        c += vec3(1.0, 0.86, 0.62) * (pow(s, 8.0) * 0.12 + pow(s, 900.0) * 6.0);
        vec2 p = v.xz / (up + 0.14) * 1.5 + time * 0.004;
        float f = fbm(p), m = smoothstep(0.47, 0.74, f);
        float shade = smoothstep(0.0, 0.32, fbm(p + sun.xz * 0.16) - 0.42);
        vec3 cloud = mix(vec3(1.0, 0.98, 0.95), vec3(0.62, 0.68, 0.76), shade * 0.75);
        c = mix(c, cloud, m * smoothstep(0.015, 0.22, up) * 0.92);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(haze, gl_FragColor.rgb, smoothstep(0.0, 0.16, v.y)); // meets the fog
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -1;
  return mesh;
}

/** A white tapered tower with a gallery and glass lantern room. */
export function makeLighthouse(height) {
  const g = new THREE.Group(), k = height / 33;
  const white = new THREE.MeshLambertMaterial({ color: 0xf3f1ea }), dark = new THREE.MeshLambertMaterial({ color: 0x23282b }), glass = new THREE.MeshPhongMaterial({ color: 0x9fb9c4, shininess: 90 });
  const add = (geo, mat, y, x = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x * k, y * k, z * k); m.scale.setScalar(k); m.castShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(3.7, 3.9, 3, 32), white, 0.5);
  add(new THREE.CylinderGeometry(2.1, 3.4, 25, 32), white, 14.5);
  add(new THREE.CylinderGeometry(2.7, 2.1, 1.2, 32), white, 27.4);
  add(new THREE.CylinderGeometry(3.1, 3.1, 0.25, 32), dark, 28.1);
  for (const y of [28.7, 29.2]) add(new THREE.TorusGeometry(3, 0.04, 6, 40).rotateX(Math.PI / 2), dark, y);
  for (let i = 0; i < 16; i++) add(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 5), dark, 28.7, Math.cos(i * Math.PI / 8) * 3, Math.sin(i * Math.PI / 8) * 3);
  add(new THREE.CylinderGeometry(1.6, 1.6, 0.9, 10), dark, 28.7);
  add(new THREE.CylinderGeometry(1.5, 1.5, 2, 10), glass, 30.1);
  add(new THREE.CylinderGeometry(0.45, 0.45, 1.3, 12), new THREE.MeshBasicMaterial({ color: 0xfff0c0 }), 30.1);
  for (let i = 0; i < 10; i++) add(new THREE.BoxGeometry(0.09, 2, 0.09), dark, 30.1, Math.cos(i * Math.PI / 5) * 1.52, Math.sin(i * Math.PI / 5) * 1.52);
  add(new THREE.ConeGeometry(1.85, 1.5, 20), dark, 31.85);
  add(new THREE.SphereGeometry(0.28, 10, 8), dark, 32.7);
  for (let i = 0; i < 8; i++) { // narrow windows up the shaft
    const y = 5 + (i >> 1) * 6, a = (i % 2) * Math.PI + (i >> 1) * 0.8, r = 3.4 - (1.3 * (y - 2)) / 25;
    add(new THREE.BoxGeometry(0.75, 1.5, 0.3), dark, y, Math.sin(a) * r, Math.cos(a) * r).rotation.y = a;
  }
  return g;
}

/** The Fond du Lac Lighthouse: eight sides, 56 ft, flagstone for the first 10 ft, timber above, a deck and a red light. */
export function makeFondDuLac() {
  const g = new THREE.Group(), mat = (color, map) => new THREE.MeshLambertMaterial({ color, map: map ?? null, flatShading: true });
  const stone = document.createElement('canvas'); stone.width = 512; stone.height = 128;
  const c = stone.getContext('2d'), r = rng(7); c.fillStyle = '#6d675d'; c.fillRect(0, 0, 512, 128);
  for (let y = 0; y < 128; y += 14) for (let x = -20 * r(); x < 512;) { const w = 18 + r() * 30, v = 120 + r() * 70; c.fillStyle = `rgb(${v + 12},${v},${v - 18})`; c.fillRect(x + 1, y + 1, w - 2, 12); x += w; }
  const map = new THREE.CanvasTexture(stone); map.colorSpace = THREE.SRGBColorSpace;
  const white = mat(0xf1efe8), dark = mat(0x2b3033), glass = mat(0x5e7681), wood = mat(0x4a3a2c);
  const add = (geo, m, y, x = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const eight = (top, low, h) => new THREE.CylinderGeometry(top, low, h, 8).rotateY(Math.PI / 8), R = Math.cos(Math.PI / 8);
  add(eight(2.75, 3.1, 4), mat(0xffffff, map), 1.05);
  add(eight(2.9, 2.9, 0.18), white, 3.1);
  const UP = 4.8, tall = 5.4 + UP;
  add(eight(1.75, 2.6, tall), white, 3.15 + tall / 2);
  for (let i = 0; i < 18; i++) { const y = 3.6 + i * 0.56, q = 2.62 - (0.85 * (y - 3.15)) / tall; add(eight(q, q + 0.02, 0.03), mat(0xd5d2c8), y); }
  const below = g.children.length;
  add(eight(2.45, 1.9, 0.35), white, 8.6);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8, b = a + Math.PI / 4, m = a + Math.PI / 8, l = 2 * 2.35 * Math.sin(Math.PI / 8);
    add(new THREE.BoxGeometry(0.1, 1.05, 0.1), white, 9.28, Math.sin(a) * 2.35, Math.cos(a) * 2.35);
    for (const y of [9.1, 9.42, 9.78]) add(new THREE.BoxGeometry(l, 0.06, 0.06), white, y, ((Math.sin(a) + Math.sin(b)) / 2) * 2.35, ((Math.cos(a) + Math.cos(b)) / 2) * 2.35).rotation.y = m;
    add(new THREE.BoxGeometry(0.12, 1.7, 0.12), white, 9.6, Math.sin(a) * 1.4, Math.cos(a) * 1.4);
  }
  add(eight(1.32, 1.32, 1.7), glass, 9.6);
  add(new THREE.ConeGeometry(1.85, 1.25, 8).rotateY(Math.PI / 8), dark, 11.05);
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.25, 8), dark, 11.72);
  add(new THREE.SphereGeometry(0.24, 12, 8), new THREE.MeshBasicMaterial({ color: 0xe2261c }), 12);
  for (const o of g.children.slice(below)) o.position.y += UP; // the deck and lantern sit on the taller shaft
  for (const y of [6, 10.2]) for (let i = 0; i < 4; i++) { const m = (i * Math.PI) / 2, q = (2.6 - (0.85 * (y - 3.15)) / tall) * R; add(new THREE.BoxGeometry(0.7, 1.1, 0.14), glass, y, Math.sin(m) * q, Math.cos(m) * q).rotation.y = m; }
  add(new THREE.BoxGeometry(1.1, 2.1, 0.2), wood, 1.05, 0, 3 * R);
  return g;
}

/** A football field seen from above, goal line to goal line plus end zones. No school lettering is known, so none is drawn. */
export function footballTexture() {
  const canvas = document.createElement('canvas'), Y = 17, W = 53.33 * Y; canvas.width = 120 * Y; canvas.height = Math.round(W);
  const c = canvas.getContext('2d'), line = (x, y, w, h) => c.fillRect(x, y, w, h);
  for (let i = 0; i < 24; i++) { c.fillStyle = i < 2 || i > 21 ? '#3f6a34' : i % 2 ? '#5d8a42' : '#547f3b'; line(i * 5 * Y, 0, 5 * Y + 1, W); }
  c.fillStyle = 'rgba(248,248,240,.92)';
  line(0, 0, 120 * Y, 5); line(0, W - 5, 120 * Y, 5); line(0, 0, 5, W); line(120 * Y - 5, 0, 5, W);
  for (let y = 10; y <= 110; y += 5) line(y * Y - 2, 0, y % 100 === 10 ? 5 : 3.5, W);
  for (let y = 11; y < 110; y++) for (const h of [0.6, 17.4, 35.3, 52]) line(y * Y - 1, h * Y, 2.5, 0.75 * Y);
  c.font = `bold ${2.1 * Y}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let y = 20; y <= 100; y += 10) for (const up of [0, 1]) { c.save(); c.translate(y * Y, up ? 8 * Y : W - 8 * Y); if (up) c.rotate(Math.PI); c.fillText(String(50 - Math.abs(60 - y)).split('').join(' '), 0, 0); c.restore(); }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return map;
}

/** Rippling water that mirrors the sky and fades into the same haze as the land. */
export function makeWater(sun, haze) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    uniforms: { sun: { value: sun }, time: { value: 0 }, haze: { value: new THREE.Vector3((haze >> 16) / 255, ((haze >> 8) & 255) / 255, (haze & 255) / 255) } },
    vertexShader: 'varying vec3 p; varying float depth; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); p = w.xyz; vec4 v = viewMatrix * w; depth = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: `
      varying vec3 p; varying float depth; uniform vec3 sun, haze; uniform float time;
      float h(vec2 q){ q = fract(q * vec2(123.34, 345.45)); q += dot(q, q + 34.345); return fract(q.x * q.y); }
      float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float swell(vec2 q){ return n(q * vec2(0.16, 0.42) + time * vec2(0.16, 0.34)) * 1.3 + n(q * 0.9 - time * vec2(0.5, 0.2)) * 0.45 + n(q * 2.7 + time * 0.8) * 0.16; }
      void main(){
        vec2 q = mod(p.xz, 4096.0); float calm = 1.0 / (1.0 + depth * 0.012), s = swell(q);
        vec3 m = normalize(vec3((s - swell(q + vec2(0.35, 0.0))) * calm, 0.9, (s - swell(q + vec2(0.0, 0.35))) * calm));
        vec3 v = normalize(cameraPosition - p); float f = 0.03 + 0.97 * pow(1.0 - max(dot(m, v), 0.0), 5.0);
        vec3 r = reflect(-v, m); vec3 sky = mix(vec3(0.50, 0.63, 0.74), vec3(0.08, 0.24, 0.52), pow(max(r.y, 0.0), 0.5));
        vec3 c = mix(vec3(0.015, 0.105, 0.15), sky, clamp(f, 0.0, 0.72));
        c += vec3(1.0, 0.86, 0.62) * pow(max(dot(r, sun), 0.0), 180.0) * 1.6 + vec3(0.6) * smoothstep(1.48, 1.72, s) * calm * 0.5;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, smoothstep(160.0, 700.0, depth));
      }`,
  });
}

/* ---------- the recorded runner ---------- */

// Kit: backwards black cap, white singlet, black shorts and calf sleeves, blue socks,
// white shoes with green soles, phone on the right arm, watch on the left.
export function makeRunner(shirt = '#f4f5f6') {
  const M = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o }), SKIN = '#c08d6c';
  const skin = M(SKIN), black = M(0x1d2026), white = M(0xf3f4f5), hair = M(0x4a3526), sock = M(0x3fa7bd), stripe = M(0x23508c), sole = M(0x7ccb3a), screen = M(0x46505a), grey = M(0x9aa1a8);
  const g = new THREE.Group();
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const joint = (parent, x, y, z = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  const cap = (r0, r1, l) => new THREE.CylinderGeometry(r0, r1, l, 16).translate(0, -l / 2, 0);
  // A limb with muscle: radii at even steps from top to bottom.
  const limbShape = (l, radii) => new THREE.LatheGeometry(new THREE.SplineCurve(radii.map((r, i) => new THREE.Vector2(r, (-l * i) / (radii.length - 1)))).getPoints(14).reverse(), 16);

  // Singlet painted on the torso: u runs round from the chest (0) to the back (0.5), v is height.
  const singlet = canvas(512, (c, s) => {
    c.fillStyle = shirt; c.fillRect(0, 0, s, s);
    const fold = c.createLinearGradient(0, s * 0.55, 0, s); fold.addColorStop(0, 'rgb(120 130 150 / 0)'); fold.addColorStop(1, 'rgb(120 130 150 / .28)');
    c.fillStyle = fold; c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgb(110 120 140 / .16)'; c.lineWidth = 5;
    for (let k = 0; k < 14; k++) { const x = (k / 14) * s; c.beginPath(); c.moveTo(x, s); c.quadraticCurveTo(x + 14, s * 0.8, x - 6, s * 0.62); c.stroke(); }
    c.fillStyle = SKIN;
    const Y = (h) => (1 - h / 0.55) * s; // height on the torso in metres
    for (const mirror of [false, true]) {
      const X = (u) => (mirror ? 1 - u : u) * s;
      c.beginPath(); c.moveTo(X(0.17), Y(0.55)); c.lineTo(X(0.17), Y(0.4)); c.quadraticCurveTo(X(0.19), Y(0.29), X(0.27), Y(0.27));
      c.quadraticCurveTo(X(0.42), Y(0.28), X(0.445), Y(0.39)); c.quadraticCurveTo(X(0.44), Y(0.45), X(0.38), Y(0.55)); c.fill();
      c.beginPath(); c.moveTo(X(0), Y(0.42)); c.quadraticCurveTo(X(0.07), Y(0.42), X(0.09), Y(0.55)); c.lineTo(X(0), Y(0.55)); c.fill();
    }
    c.beginPath(); c.moveTo(0.42 * s, 0); c.quadraticCurveTo(0.5 * s, Y(0.4), 0.58 * s, 0); c.fill();
  });
  const torso = joint(g, 0, 0.95); torso.rotation.x = 0.13;
  const outline = [[0.15, 0], [0.143, 0.08], [0.146, 0.18], [0.163, 0.29], [0.172, 0.38], [0.158, 0.45], [0.1, 0.505], [0.055, 0.535], [0.045, 0.55]];
  const body = new THREE.LatheGeometry(new THREE.SplineCurve(outline.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(26), 32);
  const p = body.attributes.position, uv = body.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, p.getY(i) / 0.55);
  add(torso, body, new THREE.MeshLambertMaterial({ map: singlet })).scale.set(1.16, 1, 0.74);
  add(torso, new THREE.CylinderGeometry(0.157, 0.163, 0.06, 32), black, 0, 0.005).scale.set(1.16, 1, 0.78);
  add(torso, new THREE.SphereGeometry(0.158, 20, 14), black, 0, -0.05, -0.012).scale.set(1.12, 0.78, 0.86);
  add(torso, new THREE.CylinderGeometry(0.05, 0.06, 0.13, 14), skin, 0, 0.58, 0.012);

  const head = joint(torso, 0, 0.685, 0.03); head.rotation.x = -0.1;
  add(head, new THREE.SphereGeometry(0.105, 24, 18), skin).scale.set(0.84, 1.18, 0.98);
  add(head, new THREE.SphereGeometry(0.106, 24, 14, 0, 6.3, 1.2, 0.62), hair, 0, 0.004, -0.007).scale.set(0.87, 1.12, 1);
  add(head, new THREE.SphereGeometry(0.114, 24, 14, 0, 6.3, 0, 1.45), black, 0, 0.022, -0.004).scale.set(0.9, 1.02, 1.03);
  add(head, new THREE.CylinderGeometry(0.075, 0.08, 0.008, 20, 1, false, Math.PI / 2, Math.PI), black, 0, 0.022, -0.1).rotation.x = -0.32;
  add(head, new THREE.CylinderGeometry(0.093, 0.09, 0.036, 20, 1, true, -1.15, 2.3), M(0x23282e, { side: THREE.DoubleSide }), 0, 0.012, 0.014);
  for (const side of [-1, 1]) {
    add(head, new THREE.SphereGeometry(0.024, 10, 8), skin, 0.089 * side, -0.004, -0.004).scale.set(0.45, 1.2, 0.8);
    add(head, new THREE.SphereGeometry(0.011, 8, 6), black, 0.097 * side, -0.012, 0.004);
  }

  g.userData.limbs = [1, -1].map((side) => { // -1 is the runner's right
    const hip = joint(g, 0.088 * side, 0.93), knee = joint(hip, 0, -0.43), ankle = joint(knee, 0, -0.4);
    add(hip, limbShape(0.44, [0.09, 0.093, 0.084, 0.068, 0.054]), skin);
    add(hip, cap(0.1, 0.112, 0.2), black).scale.z = 1.05;
    add(knee, new THREE.SphereGeometry(0.054, 14, 10), skin);
    add(knee, limbShape(0.4, [0.05, 0.05, 0.044, 0.036, 0.032]), skin);
    add(knee, limbShape(0.24, [0.056, 0.063, 0.061, 0.053, 0.046]), black, 0, -0.04, -0.003);
    add(knee, cap(0.045, 0.037, 0.12), sock, 0, -0.28);
    for (const y of [-0.295, -0.315]) add(knee, cap(0.0455, 0.045, 0.008), stripe, 0, y);
    const shoe = joint(ankle, 0, -0.045, 0.055);
    add(shoe, new THREE.CapsuleGeometry(0.043, 0.17, 6, 14).rotateX(Math.PI / 2), white, 0, 0.014).scale.set(0.95, 1.05, 1);
    add(shoe, new THREE.CapsuleGeometry(0.047, 0.18, 6, 14).rotateX(Math.PI / 2), white, 0, -0.012).scale.y = 0.48;
    add(shoe, new THREE.CapsuleGeometry(0.046, 0.18, 6, 14).rotateX(Math.PI / 2), sole, 0, -0.026).scale.y = 0.36;

    const shoulder = joint(torso, 0.193 * side, 0.445), elbow = joint(shoulder, 0, -0.29);
    shoulder.rotation.z = 0.2 * side;
    add(shoulder, new THREE.SphereGeometry(0.06, 16, 12), skin, -0.008 * side, -0.008).scale.set(1, 1.1, 1);
    add(shoulder, limbShape(0.29, [0.055, 0.053, 0.048, 0.04, 0.036]), skin);
    add(elbow, new THREE.SphereGeometry(0.037, 12, 10), skin);
    add(elbow, limbShape(0.25, [0.037, 0.042, 0.036, 0.028, 0.024]), skin);
    add(elbow, new THREE.SphereGeometry(0.038, 12, 10), skin, 0, -0.285).scale.set(0.8, 1.15, 1);
    if (side < 0) {
      add(shoulder, cap(0.054, 0.051, 0.07), black, 0, -0.12);
      add(shoulder, new THREE.BoxGeometry(0.016, 0.15, 0.082), black, -0.056, -0.15, -0.012);
      add(shoulder, new THREE.BoxGeometry(0.004, 0.132, 0.066), screen, -0.066, -0.15, -0.012);
    } else {
      add(elbow, cap(0.03, 0.03, 0.022), black, 0, -0.205);
      add(elbow, new THREE.CylinderGeometry(0.021, 0.021, 0.012, 14).rotateZ(Math.PI / 2), grey, 0.032, -0.216);
    }
    return { side, hip, knee, ankle, shoulder, elbow };
  });
  g.userData.pose = (phase) => {
    torso.rotation.y = Math.sin(phase) * 0.09;
    for (const l of g.userData.limbs) {
      const a = phase + (l.side > 0 ? 0 : Math.PI), s = Math.sin(a), c = Math.cos(a);
      l.hip.rotation.x = -0.15 - s * 0.62; // negative swings the leg forward (+z)
      l.knee.rotation.x = 0.25 + Math.max(0, c) * 1.35;
      l.ankle.rotation.x = -0.1 + Math.max(0, -s) * 0.45;
      l.shoulder.rotation.x = 0.1 + s * 0.55; l.elbow.rotation.x = -1.6; l.elbow.rotation.z = -0.28 * l.side;
    }
  };
  bake(g);
  g.visible = false;
  return g;
}

/** Merge the plain parts on each joint into one mesh, so several runners stay cheap to draw. */
function bake(group) {
  for (const o of group.children) if (o.isGroup) bake(o);
  const plain = group.children.filter((o) => o.isMesh && !o.material.map);
  if (plain.length < 2) return;
  const parts = plain.map((o) => {
    o.updateMatrix(); const geo = o.geometry.applyMatrix4(o.matrix), c = o.material.color, n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    return geo;
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.castShadow = true; group.remove(...plain); group.add(mesh);
  for (const p of parts) p.dispose();
}

/** A small year tag that floats over a runner. */
export function makeTag(text, color) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 104;
  const c = canvas.getContext('2d'); c.fillStyle = 'rgb(18 28 32 / .82)'; c.beginPath(); c.roundRect(4, 4, 248, 96, 24); c.fill();
  c.fillStyle = color; c.font = '700 76px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 128, 55);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false, transparent: true, depthWrite: false })); tag.position.y = 2.12; tag.scale.set(0.62, 0.25, 1);
  return tag;
}
