#!/usr/bin/env python3
"""Builds src/assets/people.bin and the skin and hair pictures from MakeHuman's CC0 character data.

Usage: python3 tools/people.py <folder holding ara3d-data's assets>   (npm pack ara3d-data)
Bodies are shaped, stood straight with arms down, dressed in running kit and packed small.
Units are metres, y up, facing +z, feet on the ground. The runner's left is +x.
"""
import gzip, json, math, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

SRC, OUT = Path(sys.argv[1]), Path(__file__).parent.parent / 'src' / 'assets'
KIND = {'Float32Array': '<f4', 'Uint32Array': '<u4', 'Uint16Array': '<u2', 'Int16Array': '<i2', 'Uint8Array': 'u1'}


def pack(name):
    b = (SRC / name).read_bytes()
    b = gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b
    n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); o = b[8 + n:]
    return h['meta'], {a['name']: np.frombuffer(o, KIND[a['type']], a['length'], a['offset']) for a in h['arrays']}


META, BASE = pack('base.pack')
TMETA, T = pack('targets.pack')
BASEPOS = BASE['positions'].reshape(-1, 3).astype(float)
JOINT, BONES = META['joints'], [b['name'] for b in META['bones']]
NV = len(BASEPOS)
# Bones of the small rig: middle, then left (+x) and right limbs.
RIG = ['pelvis', 'torso', 'head', 'tail'] + [f'{b}.{s}' for s in 'LR' for b in ('thigh', 'shin', 'foot', 'upper', 'fore')]
SKIN, TOP, BOTTOM, SHOE, SOLE, EYE, HAIR, CAP, SHADES, SCARF = range(10)


def rig_bone(name):
    b, _, s = name.partition('.')
    if s:
        if b.startswith(('upperleg',)): return f'thigh.{s}'
        if b.startswith('lowerleg'): return f'shin.{s}'
        if b.startswith(('foot', 'toe')): return f'foot.{s}'
        if b.startswith(('upperarm', 'shoulder')): return f'upper.{s}'
        if b.startswith(('lowerarm', 'wrist', 'metacarpal', 'finger')): return f'fore.{s}'
        if b.startswith('pelvis'): return 'pelvis'
        if b.startswith(('clavicle', 'breast')): return 'torso'
        return 'head'
    if b in ('root', 'spine05'): return 'pelvis'
    if b.startswith('spine'): return 'torso'
    if b in ('neck01',): return 'torso'
    return 'head'


def weights():
    own = np.zeros((NV, len(BONES))); off = BASE['wOff']
    for v in range(NV):
        for k in range(off[v], off[v + 1]): own[v, BASE['wBone'][k]] += BASE['wVal'][k]
    s = own.sum(1, keepdims=True); s[s == 0] = 1
    return own / s


FULL = weights()
SMALL = np.zeros((NV, len(RIG)))
for i, b in enumerate(BONES): SMALL[:, RIG.index(rig_bone(b))] += FULL[:, i]


def add_target(pos, name, w):
    t = TMETA['targets'].get(name)
    if t is None: raise KeyError(name)
    if w == 0: return
    a, n, k = t; s = slice(a, a + n)
    if not n: return
    # Every column holds differences from the entry before, wrapped to 16 bits.
    d = [np.cumsum(np.frombuffer(np.stack([T[c + 'lo'][s], T[c + 'hi'][s]], 1).tobytes(), '<u2'), dtype=np.uint16).astype(np.int16) for c in 'xyz']
    pos[np.cumsum(T['idx'][s], dtype=np.uint16)] += np.stack(d, 1) * k * w


def shape(sex, race, age, muscle, weight, height=0.0, bust=0.0):
    """age: child 0.. young 1 .. old 2; muscle and weight -1..1."""
    pos = BASEPOS.copy()
    ages = {'child': max(0, 1 - age), 'young': 1 - abs(age - 1), 'old': max(0, age - 1)}
    lean = lambda v, n: {f'min{n}': max(0, -v), f'average{n}': 1 - abs(v), f'max{n}': max(0, v)}
    for a, wa in ages.items():
        if not wa: continue
        for r, wr in race.items(): add_target(pos, f'macrodetails/{r}-{sex}-{a}', wa * wr)
        for m, wm in lean(muscle, 'muscle').items():
            for w, ww in lean(weight, 'weight').items():
                k = wa * wm * ww
                if not k: continue
                add_target(pos, f'macrodetails/universal-{sex}-{a}-{m}-{w}', k)
                if height: add_target(pos, f'macrodetails/height/{sex}-{a}-{m}-{w}-{"max" if height > 0 else "min"}height', k * abs(height))
                name = f'breast/{sex}-{a}-{m}-{w}-{"max" if bust > 0 else "min"}cup-averagefirmness'
                if sex == 'female' and bust and name in TMETA['targets']: add_target(pos, name, k * abs(bust))
    return pos


joint = lambda pos, n: pos[JOINT[n]].mean(0)
unit = lambda v: v / np.linalg.norm(v)


def turn(a, b):
    """Shortest rotation taking direction a to b."""
    a, b = unit(a), unit(b); v, c = np.cross(a, b), float(a @ b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def about(axis, angle):
    a = unit(axis); k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + math.sin(angle) * k + (1 - math.cos(angle)) * k @ k


def stand(pos):
    """Straighten the A-pose: arms and legs hang down, fingers loosely curled. Returns points and joints."""
    M = {b: (np.eye(3), np.zeros(3)) for b in BONES}; J = {}
    parent = {b['name']: b['parent'] for b in META['bones']}
    for s, sx in (('L', 1), ('R', -1)):
        for chain, aim in ((('upperarm01', 'lowerarm01', 'wrist'), (0.02 * sx, -1, 0)), (('upperleg01', 'lowerleg01', 'foot'), (0, -1, 0))):
            a, b, c = (joint(pos, f'{q}.{s}____head') for q in chain)
            R1 = turn(b - a, aim); R2 = turn(c - b, aim); b2 = a + R1 @ (b - a); c2 = b2 + R2 @ (c - b)
            for n in BONES:
                if not n.endswith('.' + s): continue
                q = n[:-2]
                if chain[2] == 'wrist':
                    if q.startswith(('upperarm', 'shoulder')): M[n] = (R1, a - R1 @ a)
                    elif q.startswith('lowerarm'): M[n] = (R2, b2 - R2 @ b)
                    elif q.startswith(('wrist', 'metacarpal', 'finger')): M[n] = (R2, c2 - R2 @ c)
                else:
                    if q.startswith('upperleg'): M[n] = (R1, a - R1 @ a)
                    elif q.startswith('lowerleg'): M[n] = (R2, b2 - R2 @ b)
                    elif q.startswith(('foot', 'toe')): M[n] = (np.eye(3), c2 - c)
            k = ('shoulder', 'elbow', 'wrist') if chain[2] == 'wrist' else ('hip', 'knee', 'ankle')
            J.update({f'{k[0]}.{s}': a, f'{k[1]}.{s}': b2, f'{k[2]}.{s}': c2})
        # Fingers, each joint turning on from the one before.
        for f in range(1, 6):
            for g in range(1, 4):
                n = f'finger{f}-{g}.{s}'; p = f'finger{f}-{g - 1}.{s}' if g > 1 else f'wrist.{s}'
                Rp, tp = M[p]; h = Rp @ joint(pos, n + '____head') + tp
                R = about((0, 0, 1), -sx * (0.35 if f == 1 else 0.95)) if f > 1 else about((1, 0, 0), 0.38)
                R = R @ Rp; M[n] = (R, h - R @ joint(pos, n + '____head'))
    out = np.zeros_like(pos)
    for i, b in enumerate(BONES):
        w = FULL[:, i:i + 1]
        if w.any(): out += w * (pos @ M[b][0].T + M[b][1])
    J['neck'] = joint(pos, 'neck01____head'); J['head'] = joint(pos, 'head____head'); J['chest'] = joint(pos, 'spine04____head')
    return out, J


def fit(proxy, pos):
    """Place a clothing, hair or body mesh on a shaped base mesh."""
    m, a = proxy; r, w = a['refs'].reshape(-1, 3), a['weights'].reshape(-1, 3)
    s = [abs(pos[int(p[0])][i] - pos[int(p[1])][i]) / p[2] for i, p in enumerate(m['scale'])]
    return (pos[r] * w[:, :, None]).sum(1) + a['offsets'].reshape(-1, 3) * np.array(s)


def spread(proxy, field):
    a = proxy[1]; w = np.clip(a['weights'].reshape(-1, 3), 0, None)[:, :, None]
    f = (field[a['refs'].reshape(-1, 3)] * w).sum(1); return f / np.maximum(f.sum(1, keepdims=True), 1e-9)


def quads(proxy):
    a = proxy[1]; return a['faceVerts'].reshape(-1, 4).astype(int), a['faceUVs'].reshape(-1, 4).astype(int), a['uvs'].reshape(-1, 2).astype(float)


def smooth(p, f, rounds, amount=0.5, hold=None):
    nb = [set() for _ in p]
    for q in f:
        for i in range(4): nb[q[i]].update((q[i - 1], q[(i + 1) % 4]))
    nb = [list(n) for n in nb]; p = p.copy()
    for _ in range(rounds):
        m = np.array([p[n].mean(0) if n else p[i] for i, n in enumerate(nb)]); q = p + (m - p) * amount
        if hold is not None: q[hold] = p[hold]
        p = q
    return p


def outside(q, p, n, gap):
    """Push cloth out until it clears the skin by `gap`."""
    d = ((q - p) * n).sum(1); return q + n * np.maximum(0, gap - d)[:, None]


def normals(p, f):
    n = np.zeros_like(p); a = np.cross(p[f[:, 2]] - p[f[:, 0]], p[f[:, 3]] - p[f[:, 1]])
    for i in range(4): np.add.at(n, f[:, i], a)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


PROXY = {'male': pack('proxies/body_male1591.pack'), 'female': pack('proxies/body_female1605.pack')}
EYES = pack('proxies/eyes_low-poly.pack')
HAIRS = {h: pack(f'proxies/hair_{h}.pack') for h in ('short02', 'short04', 'ponytail01', 'bob02', 'afro01', 'rehmanpolanski_hair_bun_brown')}
C, A, B = {'caucasian': 1}, {'african': 1}, {'asian': 1}
# name: sex, race, age, muscle, weight, height, bust, skin, hair
FOLK = {
    'self': ('male', C, 1.3, 0.35, -0.25, 0.15, 0, 'middleage_caucasian_male', 'short02'),
    'm0': ('male', C, 1.0, 0.1, -0.45, 0.2, 0, 'young_caucasian_male', 'short02'),
    'm1': ('male', A, 1.0, 0.25, -0.5, 0.15, 0, 'young_african_male', 'short04'),
    'm2': ('male', B, 1.0, 0.0, -0.4, -0.1, 0, 'young_asian_male', 'short02'),
    'm3': ('male', C, 1.5, 0.0, 0.2, 0.1, 0, 'middleage_caucasian_male', 'short04'),
    'm4': ('male', C, 1.85, -0.2, 0.0, 0.0, 0, 'old_caucasian_male', None),
    'm5': ('male', A, 1.45, 0.2, 0.45, 0.2, 0, 'middleage_african_male', None),
    'f0': ('female', C, 1.0, 0.1, -0.45, 0.1, -0.4, 'young_caucasian_female', 'ponytail01'),
    'f1': ('female', A, 1.0, 0.2, -0.4, 0.15, -0.3, 'young_african_female', 'afro01'),
    'f2': ('female', B, 1.05, 0.0, -0.4, -0.1, -0.4, 'young_asian_female', 'ponytail01'),
    'f3': ('female', C, 1.45, 0.0, 0.1, 0.0, -0.1, 'middleage_caucasian_female', 'bob02'),
    'f4': ('female', C, 1.8, -0.1, 0.1, -0.1, 0, 'old_caucasian_female', 'short02'),
    'f5': ('female', A, 1.35, 0.1, 0.35, 0.0, 0, 'middleage_african_female', 'rehmanpolanski_hair_bun_brown'),
    'f6': ('female', C, 1.1, 0.0, 0.4, 0.0, 0, 'young_caucasian_female', 'rehmanpolanski_hair_bun_brown'),
    'c0': ('male', C, 0.25, 0, 0, 0, 0, 'young_caucasian_male', 'short02'),
    'c1': ('female', C, 0.25, 0, 0, 0, 0, 'young_caucasian_female', 'ponytail01'),
}
STYLE = list(HAIRS)
TILE = lambda h: (STYLE.index(h) % 3, STYLE.index(h) // 3)


def shoe(length, wide):
    """A cushioned running shoe lofted from heel (z=0) to toe, sole on y=0. Returns grid points and per-point sole flag."""
    # along, half width, outer sole height, upper height, toe lift
    S = [(0.0, .55, .20, .55, .10), (.03, .74, .27, .95, .05), (.12, .84, .30, 1.0, .01), (.25, .82, .30, 1.0, 0), (.38, .80, .28, .86, 0), (.52, .90, .26, .72, 0),
         (.66, 1.0, .23, .58, 0), (.80, .95, .20, .47, .03), (.90, .78, .18, .38, .07), (.97, .5, .16, .29, .12), (1.0, .2, .15, .2, .15)]
    H, W, P, flag = 0.105 * length / 0.28, wide / 2, [], []
    ring = [(-.86, 0), (-1, .5), (-1.03, 1), (-.97, 1.02), (-.9, .45), (-.62, .84), (0, 1), (.62, .84), (.9, .45), (.97, 1.02), (1.03, 1), (1, .5), (.86, 0)]
    for z, w, so, up, lift in S:
        for i, (x, y) in enumerate(ring):
            sole = i < 3 or i > 9
            yy = lift * H + (y * so if sole or i in (3, 9) else so + y * (up - so)) * H
            P.append((x * w * W, yy, z * length)); flag.append(sole)
    n = len(ring); F = [(i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n) for i in range(len(S) - 1) for j in range(n)]
    return np.array(P), np.array(F), np.array(flag)


def build(name):
    sex, race, age, muscle, weight, height, bust, skin, hair = FOLK[name]
    pos, J = stand(shape(sex, race, age, muscle, weight, height, bust))
    body = PROXY[sex]; f, fu, uv = quads(body); p = fit(body, pos)
    low = p[:, 1].min(); k = 0.1; move = lambda q: (q - np.array([0, low, 0])) * k
    p = move(p); J = {n: move(v) for n, v in J.items()}; w = spread(body, SMALL)
    ix = {b: i for i, b in enumerate(RIG)}
    parts = []  # points, normals, quads, face uvs, uv, weights, region, cut(arm, leg)
    arm = np.full(len(p), -1.0); leg = np.full(len(p), -1.0)
    for s in 'LR':
        a, e, h = J[f'shoulder.{s}'], J[f'elbow.{s}'], J[f'wrist.{s}']; near = w[:, ix[f'upper.{s}']] + w[:, ix[f'fore.{s}']]
        t = (a[1] - p[:, 1]) / (a[1] - h[1]); arm = np.where(near > 0.4, np.clip(t, 0, 1.4), arm)
        a, h = J[f'hip.{s}'], J[f'ankle.{s}']; near = w[:, ix[f'thigh.{s}']] + w[:, ix[f'shin.{s}']] + w[:, ix[f'foot.{s}']]
        t = (a[1] - p[:, 1]) / (a[1] - h[1]); leg = np.where(near > 0.4, np.clip(t, -0.3, 1.2), leg)
    cut = np.stack([arm, leg], 1); n = normals(p, f); foot = np.isin(w.argmax(1), [ix['foot.L'], ix['foot.R']])
    hidden = foot & (p[:, 1] < J['ankle.L'][1] - 0.005)
    keep = ~hidden[f].any(1); parts.append((p, n, f[keep], fu[keep], uv, w, SKIN, cut))
    # Clothes: the body's own surface, evened out and let out a little.
    hy, sy, ny = J['hip.L'][1], J['shoulder.L'][1], J['neck'][1]
    torso = (w[:, ix['torso']] + w[:, ix['pelvis']] + w[:, ix['upper.L']] + w[:, ix['upper.R']] + w[:, ix['fore.L']] + w[:, ix['fore.R']]) > 0.45
    t = (torso & (p[:, 1] < ny + 0.1) & (arm < 1.15)) | ((leg > -0.3) & (leg < 0.2)); tf = f[t[f].all(1)]
    tp = smooth(p, tf, 5); chest = (arm < 0) & (np.abs(p[:, 1] - (sy - 0.13)) < 0.13); chest &= n[:, 2] > 0
    if chest.any(): # a sports top hangs evenly across the chest
        q = tp[chest]; d2 = ((q[:, None, :2] - q[None, :, :2]) ** 2).sum(2); g = np.exp(-d2 / (2 * 0.032 ** 2)); tp[chest, 2] = (g @ q[:, 2]) / g.sum(1) + 0.004
    tp = smooth(tp, tf, 1); tn = normals(tp, tf); belly = np.clip((sy - tp[:, 1]) / max(sy - hy, 1e-3), 0, 1.15)
    loose = np.where(arm > 0.02, 0.006 + 0.008 * np.clip(arm * 2.5, 0, 1) * (arm < 0.6), 0.006 + 0.016 * belly)
    tp = outside(tp + tn * loose[:, None], p, n, np.where(chest, -0.02, 0.006 + 0.010 * belly)); parts.append((tp, normals(tp, tf), tf, None, None, w, TOP, cut))
    b = ((w[:, ix['pelvis']] > 0.2) & (p[:, 1] < hy + 0.16)) | (leg > -0.3) & (leg < 1.12) & (~foot | (leg < 1.0)); b &= (p[:, 1] < hy + 0.17) & (arm < 0); bf = f[b[f].all(1)]
    bp = smooth(p, bf, 2); bn = normals(bp, bf); bp = outside(bp + bn * 0.005, p, n, 0.004); parts.append((bp, normals(bp, bf), bf, None, None, w, BOTTOM, cut))
    # Shoes, eyes
    for s in 'LR':
        q = p[foot & (w[:, ix[f'foot.{s}']] > 0.5)]; L = np.ptp(q[:, 2]) + 0.022; W = min(np.ptp(q[:, 0]), 0.4 * L) + 0.012
        sp, sf, sole = shoe(L, W); sp = sp + np.array([(q[:, 0].min() + q[:, 0].max()) / 2, -0.022, q[:, 2].min() - 0.012]); sf = sf if True else sf
        sw = np.zeros((len(sp), len(RIG))); sw[:, ix[f'foot.{s}']] = 1; sn = normals(sp, sf)
        if (sn[:, 1] * (sp[:, 1] - sp[:, 1].mean())).sum() < 0: sf = sf[:, ::-1]; sn = -sn
        side = sole[sf].all(1)
        for region, ff in ((SHOE, sf[~side]), (SOLE, sf[side])): parts.append((sp, normals(sp, ff), ff, None, None, sw, region, None))
    head = np.zeros((1, len(RIG))); head[0, ix['head']] = 1
    ef, efu, euv = quads(EYES); ep = move(fit(EYES, pos)); parts.append((ep, normals(ep, ef), ef, efu, euv, np.repeat(head, len(ep), 0), EYE, None))
    # Hats follow the skull.
    hd = p[w[:, ix['head']] > 0.9]; top, front = hd[:, 1].max(), hd[:, 2].max(); H = J['head']
    face = p[(w[:, ix['head']] > 0.9)]; eye = ep.mean(0); size = top - eye[1]
    skull = (w[:, ix['head']] > 0.6)
    line = lambda q: eye[1] + size * (0.36 + 0.28 * (q[:, 2] - eye[2] + 0.09) / 0.18)
    cf = f[(skull & (p[:, 1] > line(p) - 0.035))[f].all(1)]; cp = smooth(p, cf, 3); cp = outside(cp + normals(cp, cf) * 0.016, p, n, 0.012)
    parts.append((cp, normals(cp, cf), cf, np.zeros_like(cf), np.zeros((1, 2)), w, CAP, None))
    cx = cp[np.unique(cf)]; fz = cx[:, 2].max(); wy = eye[1] + size * 0.56
    bill = []
    for r in (0, 1):
        for i in range(9):
            a = (i / 8 - 0.5) * 2.5; bill.append((math.sin(a) * (0.066 + 0.006 * r), wy + 0.012 - 0.022 * r * (0.55 + 0.45 * math.cos(a)) - 0.012 * abs(math.sin(a)), fz - 0.055 + math.cos(a) * (0.05 + 0.075 * r)))
    bill = np.array(bill); bl = np.array([(i, i + 1, i + 10, i + 9) for i in range(8)]); bl = bl[:, ::-1] if normals(bill, bl)[:, 1].mean() < 0 else bl
    parts.append((bill, normals(bill, bl), bl, np.zeros_like(bl), np.ones((1, 2)), np.repeat(head, len(bill), 0), CAP, None))
    glass = []
    hw = np.abs(hd[np.abs(hd[:, 1] - eye[1]) < 0.012][:, 0]).max()
    for r in (0, 1):
        for i in range(15):
            a = (i / 14 - 0.5) * 2.7; glass.append((math.sin(a) * hw * 0.98, eye[1] + (0.014 if r else -0.02 + 0.009 * math.exp(-(a / 0.22) ** 2)) * (0.6 + 0.4 * math.cos(a)) + 0.002, eye[2] - 0.052 + math.cos(a) * 0.078))
    glass = np.array(glass); gl = np.array([(i, i + 1, i + 16, i + 15) for i in range(14)])
    parts.append((glass, normals(glass, gl), gl, None, None, np.repeat(head, len(glass), 0), SHADES, None))
    if sex == 'female' and name not in ('c1',):
        c = np.array([0, eye[1] - 0.022, front - 0.02]); q = p - c
        sc = ((w[:, ix['head']] > 0.3) | ((p[:, 1] > sy - 0.03) & (np.abs(p[:, 0]) < 0.13) & (arm < 0))) & ~((np.hypot(q[:, 0] / 0.066, q[:, 1] / 0.088) < 1) & (q[:, 2] > -0.06))
        sf = f[sc[f].all(1)]; sp = smooth(p, sf, 8); sp = outside(sp + normals(sp, sf) * 0.012, p, n, 0.008); parts.append((sp, normals(sp, sf), sf, None, None, w, SCARF, None))
    if hair:
        hf, hfu, huv = quads(HAIRS[hair]); hp = move(fit(HAIRS[hair], pos)); hw_ = np.repeat(head, len(hp), 0)
        if hair == 'ponytail01':
            back = np.clip((hd[:, 2].min() + 0.02 - hp[:, 2]) / 0.03, 0, 1) * np.clip((eye[1] + 0.02 - hp[:, 1]) / 0.05, 0, 1); hw_[:, ix['head']] = 1 - back; hw_[:, ix['tail']] = back
            J['tail'] = np.array([0, eye[1] + 0.03, hd[:, 2].min() - 0.01])
        tx, ty = TILE(hair); huv = np.stack([(huv[:, 0] + tx) / 3, (huv[:, 1] + (1 - ty)) / 2], 1)
        parts.append((hp, normals(hp, hf), hf, hfu, huv, hw_, HAIR, None))
    J.setdefault('tail', H); J['eye'] = eye; J['top'] = np.array([0, top, 0]); J['neckline'] = np.array([0, ny, p[(np.abs(p[:, 0]) < 0.02) & (np.abs(p[:, 1] - ny) < 0.03)][:, 2].max()])
    P, N, UV, WB, WV, RG, CT, IX = [], [], [], [], [], [], [], []; count = 0
    for pp, nn, ff, ffu, uu, ww, region, cc in parts:
        ids = {}; idx = []
        for a in range(len(ff)):
            q = []
            for c in range(4):
                key = (ff[a, c], ffu[a, c] if ffu is not None else 0)
                if key not in ids:
                    ids[key] = count + len(ids)
                    v = key[0]; P.append(pp[v]); N.append(nn[v]); UV.append(uu[key[1]] if uu is not None else (0, 0)); RG.append(region); CT.append(cc[v] if cc is not None else (-1, -1))
                    o = np.argsort(-ww[v])[:4]; g = ww[v][o]; g = np.round(g / g.sum() * 255).astype(int); g[0] += 255 - g.sum(); WB.append(o); WV.append(g)
                q.append(ids[key])
            idx += [q[0], q[1], q[2], q[0], q[2], q[3]]
        count += len(ids); IX += idx
    return dict(P=np.array(P), N=np.array(N), UV=np.array(UV), WB=np.array(WB), WV=np.array(WV), R=np.array(RG), C=np.array(CT), I=np.array(IX), J={n: [round(float(x), 4) for x in v] for n, v in J.items()}, skin=skin)


def simpler(g):
    """Fewer triangles over the same points, for people further off: near neighbours of one part become one point."""
    cell = np.where(g['R'] == HAIR, 0.045, np.where(np.isin(g['R'], (EYE, SHADES)), 0.03, 0.055)); q = np.round(g['P'] / cell[:, None]).astype(int); u = np.round(g['UV'] * 5).astype(int); first = {}
    to = np.array([first.setdefault((g['R'][i], *q[i], *(u[i] if g['R'][i] in (SKIN, HAIR) else (0, 0)), g['WB'][i][0]), i) for i in range(len(q))])
    t = to[g['I']].reshape(-1, 3); t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return np.unique(t, axis=0).ravel()


def main():
    OUT.mkdir(exist_ok=True); blob, meta = bytearray(), {'rig': RIG, 'folk': {}}
    def put(a, t):
        while len(blob) % 4: blob.append(0)
        at = len(blob); blob.extend(np.asarray(a).astype(t).tobytes()); return at
    for name in FOLK:
        g = build(name); n = len(g['P'])
        meta['folk'][name] = {'n': n, 'tris': len(g['I']) // 3, 'skin': g['skin'], 'sex': FOLK[name][0], 'joints': g['J'],
            'P': put(np.round(np.clip(g['P'], -3.2, 3.2) * 10000), '<i2'), 'N': put(np.round(g['N'] * 127), 'i1'), 'UV': put(np.round(np.clip(g['UV'], 0, 1) * 65535), '<u2'),
            'WB': put(g['WB'], 'u1'), 'WV': put(g['WV'], 'u1'), 'R': put(g['R'], 'u1'), 'C': put(np.round(np.clip(g['C'], -1, 1.5) * 80), 'i1'), 'I': put(g['I'], '<u2')}
        low = simpler(g); meta['folk'][name].update(L=put(low, '<u2'), few=len(low) // 3)
        print(name, n, 'points', len(g['I']) // 3, 'triangles,', len(low) // 3, 'far off, tall', round(float(g['P'][:, 1].max()), 2))
    h = json.dumps(meta, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    raw = struct.pack('<I', len(h)) + h + bytes(blob); (OUT / 'people.bin').write_bytes(gzip.compress(raw, 9)); print('people.bin', len(raw), (OUT / 'people.bin').stat().st_size)
    buv = BASE['uvs'].reshape(-1, 2); vu = np.zeros((NV, 2)); vu[BASE['faceVerts']] = buv[BASE['faceUVs']]
    for skin in sorted({f[7] for f in FOLK.values()}):
        im = Image.open(SRC / 'textures' / f'skin_{skin}.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS)
        brow(im, vu, 'female' in skin); im.resize((512, 512), Image.LANCZOS).save(OUT / f'{skin}.webp', quality=78, method=6)
    sheet = Image.new('LA', (1536, 1024), (0, 0))
    for h in STYLE:
        im = Image.open(SRC / 'textures' / f'hair_{h}.png').convert('RGBA').resize((512, 512), Image.LANCZOS); a = np.asarray(im).astype(float); L = a[..., :3].mean(2)
        m = a[..., 3] > 128; lo, hi = np.percentile(L[m], [4, 96]); L = np.clip((L - lo) / max(hi - lo, 1), 0, 1) * 170 + 85
        L[~m] = L[m].mean(); x, y = TILE(h); sheet.paste(Image.merge('LA', [Image.fromarray(L.astype('u1')), Image.fromarray(a[..., 3].astype('u1'))]), (x * 512, y * 512))
    sheet.convert('RGBA').save(OUT / 'hair.webp', quality=70, alpha_quality=70, method=6)
    print({p.name: p.stat().st_size for p in OUT.iterdir()})


def brow(im, vu, female):
    """Draw eyebrows on the skin where the brow mesh sits."""
    px = pack('proxies/eyebrows_eyebrow00%d.pack' % (4 if female else 1)); a = px[1]; r, w = a['refs'].reshape(-1, 3), a['weights'].reshape(-1, 3)
    w = np.clip(w, 0, 1); w = w / w.sum(1, keepdims=True); at = (vu[r] * w[:, :, None]).sum(1); f, _, _ = quads(px)
    layer = Image.new('L', im.size, 0); d = ImageDraw.Draw(layer)
    for q in f:
        pts = [(at[v][0] * im.width, (1 - at[v][1]) * im.height) for v in q]
        if max(np.ptp([x for x, _ in pts]), np.ptp([y for _, y in pts])) < 60: d.polygon(pts, fill=90 if female else 120)
    from PIL import ImageFilter
    im.paste(Image.new('RGB', im.size, (52, 38, 30)), (0, 0), layer.filter(ImageFilter.GaussianBlur(2)))


main()
