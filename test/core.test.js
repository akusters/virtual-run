import { findWater, seatRoute } from '../src/terrain.js';
import { raceFacts, seasonOf, sunAt } from '../src/races.js';
import { Traffic } from '../src/traffic.js';
import { describe, expect, it } from 'vitest';
import { BEACHES, BRIDGES, DOCKS, RIVERS, SIGNS } from '../src/places.js';
import { LANDMARKS } from '../src/landmarks.js';
import { OVERPASSES, SIGHTS } from '../src/sights.js';
import { Ground } from '../src/world.js';
import { parseHR, parseRSC, parseTreadmill, reasonOf } from '../src/sensors.js';
import { nearness, nearRoute, readDirectory, readTile, tileId } from '../src/footprints.js';
import { pastPace, buildLocal, buildRoute, parseGPX, parseRaces, raceRoute, sampleRoute } from '../src/route.js';
import { Run } from '../src/run.js';
import { buildQuery, parseOSM } from '../src/osm.js';

const dv = (...b) => new DataView(new Uint8Array(b).buffer);

describe('sensor packets', () => {
  it('reads running speed and doubles one-leg cadence', () => {
    expect(parseRSC(dv(0, 0x00, 0x03, 83))).toEqual({ speed: 3, cadence: 166 });
    expect(parseRSC(dv(0, 0x00, 0x03, 166)).cadence).toBe(166);
    expect(parseRSC(dv(0, 0, 0, 0))).toEqual({ speed: 0, cadence: 0 });
  });
  it('reads 8 and 16 bit heart rate', () => {
    expect(parseHR(dv(0, 150))).toBe(150);
    expect(parseHR(dv(1, 150, 0))).toBe(150);
  });
  it('reads treadmill speed and incline past optional fields', () => {
    // flags: average speed + distance + incline; 10.80 km/h; -1.5 %
    const r = parseTreadmill(dv(0x0e, 0, 0x38, 0x04, 0, 0, 1, 2, 3, 0xf1, 0xff, 0, 0));
    expect(r.speed).toBeCloseTo(3); expect(r.incline).toBe(-1.5);
    expect(parseTreadmill(dv(1, 0)).speed).toBeUndefined();
  });
});

describe('routes', () => {
  const gpx = (pts) => `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Hill</name><trkseg>${pts}</trkseg></trk></gpx>`;
  it('parses GPX and keeps true distance and grade', () => {
    let s = '';
    for (let i = 0; i <= 100; i++) s += `<trkpt lat="${40 + i * 0.0001}" lon="-73"><ele>${i * 0.5}</ele></trkpt>`;
    const r = buildRoute(parseGPX(gpx(s)));
    expect(r.name).toBe('Hill');
    expect(r.length).toBeCloseTo(1112, 0);
    expect(r.grade(500)).toBeCloseTo(4.5, 1);
    expect(r.at(r.length).z).toBeLessThan(r.at(0).z); // heading north
  });
  it('copes with missing elevation and rejects junk', () => {
    const r = buildRoute(parseGPX(gpx('<trkpt lat="40" lon="-73"/><trkpt lat="40.01" lon="-73"/>')));
    expect(r.hasElevation).toBe(false); expect(r.gain).toBe(0);
    expect(() => parseGPX('nope')).toThrow(); expect(() => parseGPX(gpx(''))).toThrow(/No route/);
    expect(() => buildLocal('x', [{ x: 0, z: 0, y: 0 }, { x: 5, z: 0, y: 0 }])).toThrow(/short/);
  });
  it('sample is a closed 5K with no jump at the seam', () => {
    const r = sampleRoute();
    expect(r.closed).toBe(true); expect(r.length).toBeCloseTo(5000, -1);
    const a = r.at(r.length - 1), b = r.at(1);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(3);
  });
});

describe('out and back', () => {
  it('puts both directions on one road without changing the distance', () => {
    const raw = [];
    for (let i = 0; i <= 200; i++) raw.push({ x: i * 5, z: 0, y: 10 });
    for (let i = 200; i >= 0; i--) raw.push({ x: i * 5, z: 6, y: 10 });
    const r = buildLocal('ob', raw);
    expect(r.length).toBeCloseTo(2006, 0);
    expect(Math.abs(r.at(500).z - r.at(1500).z)).toBeLessThan(0.5);
    expect(r.repeat[Math.round(1500 / r.step)]).toBe(1); expect(r.repeat[Math.round(500 / r.step)]).toBe(0);
  });
});

describe('race ghosts', () => {
  // Due north at 4 m/s for 1000 m, with a 30 s stop at halfway.
  const deg = 1 / 111194.93, points = [];
  for (let i = 0; i <= 100; i++) { points.push([43 + i * 10 * deg, -88, 200, i * 2.5 + (i > 50 ? 30 : 0)]); if (i === 50) points.push([43 + 500 * deg, -88, 200, 155]); }
  const file = JSON.stringify({ format: 'virtual-run-races', races: [{ name: 'R', date: '2026-01-01', points }] });
  it('replays the recorded pace, including stops', () => {
    const g = raceRoute(parseRaces(file)[0]).ghost;
    expect(g.total).toBe(280); expect(g.distanceAt(50)).toBeCloseTo(200, 0); expect(g.timeAt(200)).toBeCloseTo(50, 0);
    expect(g.distanceAt(140)).toBeCloseTo(500, -1); expect(g.distanceAt(205)).toBeCloseTo(700, 0);
    expect(g.distanceAt(999)).toBeCloseTo(1000, 0);
    for (let d = 0; d < 1000; d += 37) expect(g.distanceAt(g.timeAt(d))).toBeCloseTo(d, 3);
  });
  it('has no ghost without times, and rejects other files', () => {
    expect(sampleRoute().ghost).toBe(null);
    expect(() => parseRaces('{"a":1}')).toThrow(); expect(() => parseRaces('{')).toThrow();
  });
});

describe('run', () => {
  const go = (run, s, t0 = 0, feed) => { for (let t = 0; t < s; t += 0.05) { feed?.(t0 + t * 1000); run.tick(0.05, t0 + t * 1000); } };
  it('covers the expected distance, then finishes', () => {
    const run = new Run(500); run.manualSpeed = 3; go(run, 100);
    expect(run.distance).toBeGreaterThan(295); expect(run.distance).toBeLessThan(300);
    go(run, 100); expect(run.finished).toBe(true); expect(run.distance).toBe(500);
  });
  it('stops when the watch goes silent, and the clock stops too', () => {
    const run = new Run(1e5); run.source = 'watch';
    go(run, 10, 0, (now) => run.reading('watch', 3, now));
    go(run, 20, 10000); expect(run.speed).toBe(0); expect(run.signalLost(30000)).toBe(true);
    const t = run.time; go(run, 5, 30000); expect(run.time).toBe(t);
  });
  it('calibrates watch speed to the treadmill display', () => {
    const run = new Run(1e5); run.source = 'watch'; run.reading('watch', 3, 0);
    expect(run.matchTo(3.3, 0)).toBe(true); expect(run.calibration).toBeCloseTo(1.1);
    expect(run.matchTo(9, 0)).toBe(false); expect(run.calibration).toBeCloseTo(1.1);
  });
});

describe('map data', () => {
  it('limits query size and sorts features', () => {
    const geo = Array.from({ length: 5000 }, (_, i) => ({ lat: 40 + i / 1e5, lon: -73 }));
    expect(buildQuery(geo).length).toBeLessThan(12000);
    const g = [[0, 0], [0, 1], [1, 1], [0, 0]].map(([lat, lon]) => ({ lat, lon }));
    const r = parseOSM({ elements: [
      { type: 'way', geometry: g, tags: { building: 'yes', 'building:levels': '10' } },
      { type: 'way', geometry: g, tags: { highway: 'primary' } },
      { type: 'way', geometry: g, tags: { natural: 'water' } },
    ] }, (p) => ({ x: p.lon, z: -p.lat }));
    expect(r.buildings[0].height).toBe(32); expect(r.roads[0].width).toBe(12); expect(r.water).toHaveLength(1);
  });
});

describe('terrain', () => {
  // 100 x 100 pixels of 14 m: land rises to the west, a lake fills the east, with its bed showing far out.
  const w = 100, h = Float32Array.from({ length: w * w }, (_, i) => { const x = i % w, y = Math.floor(i / w); return x < 40 ? 178 + (40 - x) * 0.4 + Math.sin(y + x * 2) * 0.1 : x < 90 ? 176.7 : 170 - y * 0.1; });
  it('finds a lake with its offshore bed, and not the land', () => {
    const l = findWater(h, w, 30);
    expect(l[50 * w + 60]).toBeCloseTo(176.7, 3); expect(l[50 * w + 95]).toBeCloseTo(176.7, 3); expect(l[50 * w + 20]).toBeNaN();
  });
  it('does not mistake a level neighbourhood for water, but keeps a lower pool of the river', () => {
    const block = (v) => h.map((q, i) => { const x = i % w, y = Math.floor(i / w); return x > 5 && x < 25 && y > 20 && y < 60 ? v : q; }), at = 40 * w + 15;
    expect(findWater(block(189), w, 30)[at]).toBeNaN(); expect(findWater(block(189), w, 30)[at + 45]).toBeCloseTo(176.7, 3);
    expect(findWater(block(174), w, 30)[at]).toBe(174);
    expect(findWater(block(189).map((v) => (v === h[at + 45] ? 200 + Math.random() : v)), w, 30)[at]).toBeNaN();
  });
  it('ignores small flat patches', () => {
    const f = h.map((_, i) => 200 + Math.sin(i * 1.7)); for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) f[y * w + x] = 200;
    expect(findWater(f, w, 14).every(Number.isNaN)).toBe(true);
  });
  it('keeps the road above water and on the land', () => {
    const route = { n: 100, step: 5, x: Array.from({ length: 100 }, (_, i) => i), z: Array(100).fill(0), y: Array(100).fill(150) };
    const y = seatRoute(route, { at: (x) => (x > 50 && x < 60 ? { land: 174, level: 176, shore: 176 } : { land: 180, level: NaN, shore: NaN }) });
    expect(y[10]).toBeCloseTo(180, 5); expect(y[55]).toBeCloseTo(180, 5);
  });
});

describe('landmarks and golf', () => {
  it('reads golf shapes and lighthouses mapped as points or outlines', () => {
    const sq = [[0, 0], [0, 1], [1, 1], [0, 0]].map(([lat, lon]) => ({ lat, lon }));
    const r = parseOSM({ elements: [
      { type: 'way', tags: { golf: 'green' }, geometry: sq }, { type: 'way', tags: { leisure: 'golf_course' }, geometry: sq },
      { type: 'node', tags: { man_made: 'lighthouse', height: '33' }, lat: 2, lon: 3 },
      { type: 'way', tags: { man_made: 'lighthouse', building: 'yes', height: '33 m' }, geometry: sq },
      { type: 'node', tags: { man_made: 'lighthouse' }, lat: 5, lon: 5 },
    ] }, (p) => ({ x: p.lon, z: p.lat }));
    expect(r.areas.map((s) => s.kind)).toEqual(['green', 'course']); expect(r.woods).toEqual([]); expect(r.buildings).toEqual([]);
    expect(r.lighthouses[0]).toEqual({ x: 3, z: 2, height: 33 }); expect(r.lighthouses.length).toBe(2);
  });
});

describe('connection errors', () => {
  it('explains errors whatever shape the browser sends', () => {
    expect([new Error('a'), 'b', 3, { localizedDescription: 'c' }, { error: 'd' }, { code: 7 }, undefined, null, {}].map(reasonOf)).toEqual(['a', 'b', '3', 'c', 'd', '{"code":7}', '', '', '']);
  });
});

describe('other people', () => {
  it('fills both directions with everyone, and nobody walks through anybody', () => {
    const t = new Traffic(16000, 3), seen = { 1: new Set(), '-1': new Set() }, looks = { female: new Set(), age: new Set(), skin: new Set() };
    let hits = 0, active = 0, steps = 0;
    for (let s = 0, me = 0; me < 15500; s += 0.1, me += 0.3) {
      t.step(0.1, me, 3); steps++;
      const on = t.groups.filter((g) => !g.off); active += on.length;
      for (const g of on) {
        seen[g.dir].add(g.type); for (const p of g.people) for (const k in looks) looks[k].add(p[k]);
        expect(g.lane).toBeGreaterThan(0.8);
        for (const o of on) { const ahead = (o.d - g.d) * g.dir; if (o !== g && t.clash(g, o) && ahead >= 0 && ahead < o.long) hits++; }
      }
    }
    for (const dir of [1, -1]) for (const type of ['runner', 'runners', 'dogwalk', 'dogrun', 'couple', 'olderCouple', 'cyclist', 'cyclists', 'family', 'walker', 'team']) expect(seen[dir]).toContain(type);
    expect(looks.female.size).toBe(2); expect(looks.age.size).toBe(4); expect(looks.skin.size).toBeGreaterThan(6);
    expect(active / steps).toBeGreaterThan(8); expect(hits).toBe(0);
  });
});

describe('shore and park features', () => {
  it('sorts paths, piers, areas, barriers and trees', () => {
    const line = [[0, 0], [0, 20]].map(([lat, lon]) => ({ lat, lon })), ring = [[0, 0], [0, 9], [9, 9], [0, 0]].map(([lat, lon]) => ({ lat, lon })), way = (tags, geometry) => ({ type: 'way', tags, geometry });
    const r = parseOSM({ elements: [way({ highway: 'footway' }, line), way({ highway: 'footway', footway: 'crossing' }, line), way({ highway: 'residential' }, line), way({ man_made: 'pier' }, line), way({ man_made: 'breakwater' }, ring),
      way({ natural: 'beach' }, ring), way({ leisure: 'park' }, ring), way({ amenity: 'parking' }, ring), way({ leisure: 'park' }, line), way({ barrier: 'hedge' }, line), way({ natural: 'tree_row' }, line), way({ natural: 'water' }, ring),
      { type: 'node', tags: { natural: 'tree', leaf_type: 'needleleaved' }, lat: 1, lon: 2 }, { type: 'node', tags: { amenity: 'bench' }, lat: 1, lon: 2 }] }, (p) => ({ x: p.lon, z: p.lat }));
    expect([r.paths.length, r.roads.length, r.water.length, r.woods.length, r.benches.length, r.barriers.length]).toEqual([1, 1, 1, 0, 1, 1]);
    expect(r.piers.map((p) => [p.kind, p.closed])).toEqual([['pier', false], ['rocks', true]]);
    expect(r.areas.map((a) => a.kind)).toEqual(['beach', 'park', 'parking']);
    expect(r.trees.length).toBe(4); expect(r.trees[3].needles).toBe(true);
  });
});

describe('ponds, tracks and football fields', () => {
  it('joins split outlines, keeps islands, and finds a marked field', () => {
    const g = (...p) => p.map(([lat, lon]) => ({ lat, lon })), way = (role, geometry) => ({ type: 'way', role, geometry });
    const island = g([4, 4], [4, 5], [5, 5], [4, 4]), members = [way('outer', g([0, 0], [0, 9], [9, 9])), way('outer', g([0, 0], [9, 0], [9, 9])), way('inner', island)];
    const r = parseOSM({ elements: [{ type: 'relation', tags: { natural: 'water', water: 'pond' }, members }, { type: 'relation', tags: { leisure: 'track' }, members }, { type: 'relation', tags: { natural: 'water' }, members: members.slice(0, 1) },
      { type: 'way', tags: { leisure: 'pitch', sport: 'american_football' }, geometry: g([0, 0], [0, 9], [9, 9], [0, 0]) }] }, (p) => ({ x: p.lon, z: p.lat }));
    expect(r.water.map((w) => [w.pts.length, w.holes.length])).toEqual([[4, 1]]);
    expect(r.areas.map((a) => a.kind)).toEqual(['track', 'football']);
  });
});

describe('racing earlier runs', () => {
  const race = { name: 'A', date: '2026-01-01', points: Array.from({ length: 50 }, (_, i) => [42 + i * 0.0002, -87, 200, i * 6]) };
  it('stretches an earlier run from start to finish', () => {
    const p = pastPace([[2, 5], [502, 105], [1002, 305]], 2000);
    expect(p.total).toBe(300); expect(p.distanceAt(100)).toBeCloseTo(1000); expect(p.timeAt(1000)).toBeCloseTo(100); expect(p.distanceAt(999)).toBe(2000); expect(p.distanceAt(0)).toBe(0);
  });
  it('keeps good earlier runs, drops broken ones, and still reads old files', () => {
    const r = raceRoute({ ...race, past: [{ date: '2020-05-01', run: [[0, 0], [1000, 400]] }, { date: 'x', run: [[0, 0], [5, 'a']] }, null] });
    expect(r.past.map((p) => p.date)).toEqual(['2020-05-01']); expect(raceRoute(race).past).toEqual([]);
  });
});

describe('building outlines', () => {
  it('numbers tiles along the curve', () => { expect([tileId(0, 0, 0), tileId(1, 0, 0), tileId(1, 0, 1), tileId(1, 1, 1), tileId(1, 1, 0), tileId(2, 0, 0)]).toEqual([0, 1, 2, 3, 4, 5]); expect(tileId(12, 3423, 1763)).toBe(19078479); });
  it('reads a directory', () => expect(readDirectory(new Uint8Array([2, 5, 3, 1, 1, 10, 20, 1, 0]))).toEqual([{ id: 5, run: 1, size: 10, at: 0 }, { id: 8, run: 1, size: 20, at: 10 }]));
  it('reads an outline and its floors from a tile', () => {
    const text = (s) => [...new TextEncoder().encode(s)], part = (f, b) => [f * 8 + 2, b.length, ...b];
    const square = [9, 0, 0, 26, 20, 0, 0, 20, 19, 0, 15], feature = [...part(2, [0, 0]), 24, 3, ...part(4, square)];
    const layer = [...part(1, text('building')), ...part(2, feature), ...part(3, text('num_floors')), ...part(4, [48, 4]), 40, 100];
    const [b, ...rest] = readTile(new Uint8Array(part(3, layer)), 'building');
    expect(rest).toEqual([]); expect(b.tags).toEqual({ num_floors: 2 }); expect(b.pts).toEqual([[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]);
  });
  it('does not trust tall guesses', () => expect(nearRoute([{ pts: [{ x: 9, z: 0 }], tags: { height: 33, '@height_source': 'Microsoft ML Buildings' } }], { n: 1, x: [0], z: [0] })[0].height).toBe(12));
  it('knows what is close to the course', () => { const near = nearness({ n: 4, x: [0, 0, 0, 400], z: [0, 0, 0, 0] }); expect([near({ x: 0, z: 150 }, 170), near({ x: 0, z: 180 }, 170), near({ x: 390, z: 5 }, 20), near({ x: 200, z: 0 }, 90)]).toEqual([true, false, true, false]); });
  it('reads lines from a tile', () => {
    // One layer "a" holding one line from (1,1) to (3,1) of an extent of 4.
    const shape = [9, 2, 2, 10, 4, 0], feature = [24, 2, 34, shape.length, ...shape], layer = [10, 1, 97, 18, feature.length, ...feature, 40, 4];
    expect(readTile(new Uint8Array([26, layer.length, ...layer]), 'a', true)[0].pts).toEqual([[0.25, 0.25], [0.75, 0.25]]);
    expect(readTile(new Uint8Array([26, layer.length, ...layer]), 'a')).toEqual([]);
  });
  it('keeps what is near the course, closest first', () => {
    const at = (x) => [{ x, z: 0 }, { x: x + 5, z: 0 }, { x, z: 5 }], route = { n: 3, x: [0, 0, 0], z: [0, 5, 10] };
    expect(nearRoute([{ pts: at(100), tags: {} }, { pts: at(20), tags: { height: 9 } }, { pts: at(900), tags: {} }, { pts: at(30), tags: { is_underground: true } }], route).map((b) => b.height)).toEqual([9, 6.5]);
  });
});

describe('race day', () => {
  it('knows the races by name and keeps the two lighthouse runs apart', () => {
    expect(raceFacts('Strider Half Marathon').water).toEqual([1.8, 4.5, 6.2, 8.5, 10.7, 12.6]);
    expect(raceFacts('Racine Lighthouse Run 4 Mile').hour).toBe(8.25); expect(raceFacts('Racine Lighthouse Run 10 Mile').hour).toBe(8);
    expect(raceFacts('Morning Run')).toBe(null);
  });

  it('picks the season from the date', () => {
    expect(['2020-12-12', '2020-02-15', '2020-05-09', '2020-07-04', '2020-10-24', '2020-11-26', ''].map(seasonOf)).toEqual(['snow', 'snow', 'spring', 'summer', 'autumn', 'bare', 'summer']);
  });

  it('puts the sun where it should be', () => {
    const high = (v) => (Math.asin(v.y) * 180) / Math.PI, noon = sunAt('2026-06-21', 12.87, 43, -88); // solar noon under daylight time
    expect(high(noon)).toBeCloseTo(70.4, 0); expect(noon.z).toBeGreaterThan(0); expect(Math.abs(noon.x)).toBeLessThan(0.05);
    const winter = sunAt('2020-12-12', 9, 43, -88); expect(high(winter)).toBeGreaterThan(8); expect(high(winter)).toBeLessThan(20); expect(winter.x).toBeGreaterThan(0.5);
  });

  it('fills the road with numbered runners only', () => {
    const t = new Traffic(9000, 4, 0, { field: 3, cold: true });
    for (let i = 0, d = 100; i < 3000; i++, d += 0.3) { t.step(0.1, d, 3); for (const g of t.groups) if (!g.off) { expect(g.dir).toBe(1); expect(g.dogs.length).toBe(0); expect(g.people.every((p) => p.kind === 'run' && p.bib > 0)).toBe(true); } }
    expect(t.groups.filter((g) => !g.off).length).toBeGreaterThan(8);
  });

  it('keeps the age it was given, and picks one when given none', () => {
    const t = new Traffic(9000, 4); for (let i = 0; i < 20; i++) expect(t.person('walk', { age: undefined }).age).toMatch(/adult|older/);
  });
});

describe('built-in places', () => {
  it('has sound coordinates for all of them', () => {
    const all = [...RIVERS, ...BEACHES].flatMap((p) => p.pts).concat(DOCKS.flat(), SIGNS, LANDMARKS, BRIDGES.flatMap((b) => [b.from, b.to]));
    for (const p of all) { expect(p.lat).toBeGreaterThan(41); expect(p.lat).toBeLessThan(46); expect(p.lon).toBeGreaterThan(-91); expect(p.lon).toBeLessThan(-86); }
  });
  it('builds the newer landmarks without broken corners', () => {
    for (const l of SIGHTS) { let n = 0; l.make().traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position.array; n += p.length; expect(p.every(Number.isFinite), l.name).toBe(true); }); expect(n, l.name).toBeGreaterThan(100); }
  });
  it('knows how each bridge over a course is built', () => { for (const b of OVERPASSES) { expect(['road', 'foot', 'rail', 'glass', 'viaduct']).toContain(b.style); expect(b.wide).toBeGreaterThan(3); } });
  it('measures along and off a bridge', () => {
    const b = { x0: 0, z0: 0, x1: 0, z1: 80 }, [s, o, l] = Ground.onDeck(b, 5, 20);
    expect([s, Math.abs(o), l]).toEqual([20, 5, 80]);
  });
});
