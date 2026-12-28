// Who else is out on the course, and where. Positions only; people.js draws them.
import { rng } from './look.js';

const AHEAD = 270, BEHIND = 45;
const SKIN = [0xf0cdb0, 0xe3b591, 0xd09a72, 0xb9805a, 0x9a6544, 0x7a4c32, 0x5b3725, 0x452a1e];
const HAIR = [0x17130f, 0x2b1d14, 0x4a2f1d, 0x7a5230, 0xb98d4f, 0x8f3f1f, 0x17130f, 0x2b1d14], GREY = [0xb9b6b0, 0xdedbd4, 0x8b8883];
const BRIGHT = [0xd8433b, 0xef7f2d, 0xf2c230, 0x3f9d57, 0x1f8a8a, 0x2f6fc0, 0x5a4bb0, 0xb0417f, 0xe77fa6, 0x24303f, 0x7d8a93, 0xb7e04a, 0xe9e4d8];
const PLAIN = [0x1d2129, 0x24303f, 0x37404a, 0x5b5148, 0x4d5b3f, 0x6b2f3a, 0x8b7d68];
const TEAMS = [[0x7b1f2e, 0xf0c33c], [0x1d3f8f, 0xf3f3ee], [0x1f6b45, 0xf3f3ee], [0x4b2a86, 0xf0c33c], [0xc4501c, 0x1d2129], [0x15181d, 0xd8433b]];
const COATS = [0x2b2320, 0xb8905c, 0xe3d8c2, 0x6e4a30, 0x85878a, 0x94603a];
// Wide enough apart that two runners abreast fit between a cyclist and a walker.
// Oncoming traffic keeps further left, leaving room for the recorded runner.
const LANES = { 1: { bike: 0.98, run: 1.65, walk: 2.75 }, '-1': { bike: 1.65, run: 2.1, walk: 3.2 } };
/** Everyone in the deck turns up before anyone repeats. */
const DECK = ['runner', 'runner', 'runner', 'runner', 'runners', 'runners', 'dogwalk', 'dogwalk', 'dogrun', 'couple', 'couple', 'olderCouple', 'cyclist', 'cyclist', 'cyclists', 'family', 'walker', 'team'];

export class Traffic {
  /** `room` moves oncoming people further left, for when several recorded runners share the road. */
  constructor(length, seed = 7, room = 0, { cold = false, festive = false, patriot = false, field = 0, both = false } = {}) {
    this.room = room; this.cold = cold; this.festive = festive; this.patriot = patriot; this.field = field; this.both = both;
    this.length = length; this.r = rng(seed); this.groups = []; this.decks = { 1: [], '-1': [] };
    for (const dir of [1, -1]) for (let i = 0; i < (!field ? 6 : dir > 0 ? 6 + field * 3 : both ? 3 + field : 0); i++) this.groups.push({ dir, off: true });
  }

  pick(list) { return list[Math.floor(this.r() * list.length)]; }
  span(a, b) { return a + (b - a) * this.r(); }

  person(kind, over = {}) {
    const age = over.age ?? (this.r() < 0.2 ? 'older' : 'adult'), female = over.female ?? this.r() < 0.5, sport = kind !== 'walk';
    const covered = female && age !== 'child' && this.r() < 0.08;
    const tall = age === 'child' ? this.span(0.68, 0.8) : age === 'teen' ? this.span(0.93, 1.03) : (female ? this.span(0.9, 1) : this.span(0.97, 1.09));
    const p = {
      kind, age, female, tall, broad: age === 'child' || age === 'teen' ? this.span(0.84, 0.95) : this.span(0.9, sport ? 1.12 : 1.27), phase: this.r() * 6.28,
      skin: this.pick(SKIN), hair: age === 'older' ? this.pick(GREY) : this.pick(HAIR), top: this.pick(BRIGHT), bottom: this.pick(PLAIN), shoes: this.pick(BRIGHT), sock: this.r() < 0.6 ? 0xe9e9e4 : 0x22262c,
      style: covered ? 'scarf' : female ? this.pick(age === 'older' ? ['short', 'bun', 'bob'] : ['ponytail', 'ponytail', 'bun', 'bob', 'long', 'curly']) : this.pick(age === 'older' ? ['short', 'none', 'short'] : ['short', 'short', 'short', 'curly', 'none']),
      hat: covered ? null : this.r() < 0.28 ? this.pick(BRIGHT) : null, shades: this.r() < 0.25, beard: !female && age !== 'child' && age !== 'teen' && this.r() < 0.35,
      sleeves: covered ? 'long' : sport ? this.pick(['none', 'short', 'short', 'long']) : this.pick(['short', 'long', 'long']),
      legs: covered ? 'long' : sport ? this.pick(female ? ['shorts', 'tights', 'tights'] : ['shorts', 'shorts', 'tights']) : this.pick(['long', 'long', 'shorts']),
      side: 0, back: 0, ...over, age,
    };
    if (SKIN.indexOf(p.skin) > 3 && age !== 'older' && !over.hair) p.hair = HAIR[this.r() < 0.7 ? 0 : 1];
    if (this.cold && age !== 'child' && !over.sleeves) { p.sleeves = this.r() < 0.85 ? 'long' : 'short'; if (!sport || this.r() < 0.75) p.legs = sport ? 'tights' : 'long'; if (!covered && over.hat === undefined && this.r() < 0.4) p.hat = this.pick(BRIGHT); }
    if (this.festive && over.festive !== false && this.r() < 0.45) { p.top = this.pick([0xc4161c, 0xc4161c, 0x147a3c, 0xf2f2ee]); if (!covered && this.r() < 0.6) p.hat = this.pick([0xc4161c, 0x147a3c]); }
    if (this.patriot && over.festive !== false && this.r() < 0.8) { // Fourth of July
      if (this.r() < 0.5) { p.usa = true; p.top = 0xf2f1ec; } else p.top = this.pick([0xb8202e, 0x24366f, 0xf2f1ec]);
      if (!covered && this.r() < 0.55) p.hat = this.pick([0xb8202e, 0x24366f, 0xf2f1ec]);
      if (this.r() < 0.4) p.bottom = this.pick([0x24366f, 0xb8202e]);
    }
    if (this.field && kind === 'run') p.bib = 1 + Math.floor(this.r() * 63);
    if (p.style === 'none') p.hat ??= this.r() < 0.4 ? this.pick(BRIGHT) : null;
    return p;
  }

  dog() { return { size: this.span(0.55, 1.12), coat: this.pick(COATS), phase: this.r() * 6.28 }; }

  /** A new group. `lane` is metres from the centre line; members spread outwards from it. */
  make(dir) {
    if (this.field) return this.racers(dir);
    if (!this.decks[dir].length) { const d = [...DECK]; for (let i = d.length - 1; i; i--) { const j = Math.floor(this.r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } this.decks[dir] = d; }
    const type = this.decks[dir].pop(), two = [{ side: 0, back: 0 }, { side: 0.68, back: 0.15 }];
    const g = { type, dir, people: [], dogs: [] };
    if (type === 'runner') g.people = [this.person('run')];
    else if (type === 'runners') g.people = two.map((o) => this.person('run', o));
    else if (type === 'dogrun') { g.people = [this.person('run')]; g.dogs = [this.dog()]; }
    else if (type === 'dogwalk') { g.people = [this.person('walk')]; g.dogs = this.r() < 0.3 ? [this.dog(), this.dog()] : [this.dog()]; }
    else if (type === 'walker') g.people = [this.person('walk')];
    else if (type === 'couple') { const f = this.r() < 0.5; g.people = [this.person('walk', { ...two[0], female: f, age: 'adult' }), this.person('walk', { ...two[1], female: this.r() < 0.85 ? !f : f, age: 'adult' })]; }
    else if (type === 'olderCouple') g.people = two.map((o, i) => this.person('walk', { ...o, female: !i, age: 'older' }));
    else if (type === 'family') { const skin = Math.floor(this.r() * SKIN.length); g.people = [this.person('walk', { ...two[0], age: 'adult', skin: SKIN[skin] }), this.person('walk', { ...two[1], age: 'child', skin: SKIN[skin] })]; }
    else if (type === 'cyclist') g.people = [this.person('bike')];
    else if (type === 'cyclists') g.people = [0, 3.2].map((back) => this.person('bike', { back }));
    else {
      const [top, bottom] = this.pick(TEAMS), mix = this.r(), n = 7 + Math.floor(this.r() * 3);
      for (let i = 0; i < n; i++) g.people.push(this.person('run', { age: 'teen', female: mix < 0.35 ? true : mix < 0.7 ? false : i % 2 === 0, top, bottom, sleeves: 'none', legs: 'shorts', hat: null, side: (i % 2) * 0.7, back: Math.floor(i / 2) * 1.7 + (i % 2) * 0.6 + this.r() * 0.3 }));
    }
    const kind = g.people[0].kind;
    g.kind = kind; g.lane = LANES[dir][kind] + (dir < 0 ? this.room : 0);
    g.width = Math.max(...g.people.map((p) => p.side)) + (g.dogs.length ? 0.65 : 0); g.long = Math.max(...g.people.map((p) => p.back)) + (kind === 'bike' ? 1.8 : 0.8);
    g.pace = kind === 'bike' ? this.span(4.8, 7) : type === 'team' ? this.span(3.7, 4.3) : kind === 'run' ? this.span(2.3, 3.7) : type === 'family' || type === 'olderCouple' ? this.span(0.95, 1.15) : this.span(1.2, 1.5);
    g.speed = g.pace;
    return g;
  }

  /** People in the same race, wearing numbers. */
  racers(dir) {
    const n = this.r() < 0.55 ? 1 : this.r() < 0.7 ? 2 : 3, pace = this.span(2.25, 3.9);
    const g = { type: n > 1 ? 'runners' : 'runner', dir, kind: 'run', dogs: [], people: Array.from({ length: n }, (_, i) => this.person('run', { side: i === 1 ? 0.72 : 0, back: i === 2 ? 1.5 : i * 0.25, ...(this.r() < 0.1 ? { age: 'teen' } : {}) })) };
    g.lane = dir < 0 ? LANES[dir].run + this.room : this.pick(this.field > 2 && !this.both ? [1.1, 1.75, 2.4, -2.5] : [1.1, 1.75, 2.4]);
    if (g.lane > 2 && dir > 0) for (const p of g.people) p.side = 0; // stay on the road
    g.width = Math.max(...g.people.map((p) => p.side)); g.long = Math.max(...g.people.map((p) => p.back)) + 0.8; g.speed = g.pace = pace;
    return g;
  }

  /** Would these two brush past each other? */
  clash(a, b) { return a.dir === b.dir && a.lane < b.lane + b.width + 0.4 && b.lane < a.lane + a.width + 0.4; }

  place(i, me, mySpeed, first) {
    const { dir } = this.groups[i], g = this.waiting?.[i] ?? this.make(dir);
    (this.waiting ??= [])[i] = g; // keep the drawn card until there is room for it
    for (let k = 0; k < 6; k++) {
      const overtakes = dir > 0 && g.pace > mySpeed + 0.2 && me > BEHIND;
      const d = me + (first ? this.span(14, AHEAD) : overtakes ? -this.span(BEHIND - 12, BEHIND - 2) : this.span(AHEAD - 45, AHEAD));
      if (d < 2 || d > this.length - 2) continue;
      if (this.groups.some((o) => !o.off && o.dir === dir && this.clash(o, g) && Math.abs(o.d - d) < (this.field ? 9 - this.field * 1.7 : 9) + g.long + o.long)) continue;
      this.waiting[i] = null; this.groups[i] = Object.assign(g, { d, off: false });
      return;
    }
    this.groups[i] = { dir, off: true };
  }

  /** Move everyone on. `me` is the viewer's distance along the course. */
  step(dt, me, mySpeed) {
    const jump = this.me === undefined || Math.abs(me - this.me) > 60; this.me = me;
    this.groups.forEach((g, i) => {
      if (jump) g.off = true;
      if (!g.off) {
        const rel = g.d - me;
        if (rel < -BEHIND - g.long || rel > AHEAD + 25 || g.d < 0.5 || g.d > this.length - 0.5) this.groups[i] = g = { dir: g.dir, off: true };
      }
      if (g.off) this.place(i, me, mySpeed, jump);
    });
    for (const g of this.groups) {
      if (g.off) continue;
      let speed = g.pace;
      for (const o of this.groups) {
        const ahead = (o.d - g.d) * g.dir;
        if (o === g || o.off || ahead < 0 || !this.clash(g, o)) continue;
        speed = Math.min(speed, Math.max(0.4, o.speed + (ahead - o.long - 3) * 0.6)); // settle in three metres behind
      }
      g.speed += (speed - g.speed) * Math.min(1, dt * 3);
      g.d += g.speed * g.dir * dt;
      const stride = g.kind === 'run' ? 2.75 : 1.85;
      for (const p of g.people) p.phase += dt * (p.kind === 'bike' ? g.speed * 1.1 : stride * Math.PI * Math.sqrt(1 / p.tall));
      for (const h of g.dogs) h.phase += (dt * (4 + g.speed * 3.2)) / Math.sqrt(h.size);
    }
  }
}
