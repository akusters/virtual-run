import { describe, expect, it } from 'vitest';
import { parseHR, parseRSC, parseTreadmill } from '../src/sensors.js';
import { buildLocal, buildRoute, parseGPX, parseRaces, raceRoute, sampleRoute } from '../src/route.js';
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
