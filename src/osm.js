// Real surroundings from OpenStreetMap, through the public Overpass API.
import { fetchBuildings, fetchForest, fetchStreets } from './footprints.js';
import { keptData } from './kept.js';
import { makeProjection } from './route.js';

/** Whether a point lies in an outline. */
export function inside(pts, x, z) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if (pts[i].z > z !== pts[j].z > z && x < ((pts[j].x - pts[i].x) * (z - pts[i].z)) / (pts[j].z - pts[i].z) + pts[i].x) hit = !hit;
  return hit;
}

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const MAX_OSM_LENGTH = 35000; // metres; longer routes are too heavy for a free public server

export function buildQuery(geo) {
  // `around` accepts a polyline; ~85 points is plenty for a 90 m corridor.
  const every = Math.max(1, Math.ceil(geo.length / 84));
  const line = geo.filter((_, i) => i % every === 0 || i === geo.length - 1)
    .map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(',');
  const wide = line.replace(/([^,]+,[^,]+),([^,]+,[^,]+)(?=,)/g, '$1'); // half the points will do for wide searches
  return `[out:json][timeout:40][maxsize:67108864];(
way(around:90,${line})[building];
way(around:90,${line})[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|pedestrian)$"];
way(around:200,${wide})[~"^(natural|leisure|landuse|amenity)$"~"^(water|wood|forest|beach|sand|park|garden|grass|pitch|playground|parking|golf_course)$"];
rel(around:200,${wide})[~"^(water|leisure)$"~"^(pond|basin|reservoir|track)$"];
way(around:250,${wide})[golf~"^(fairway|green|tee|bunker)$"];
way(around:350,${wide})[man_made~"^(pier|breakwater|groyne)$"];
way(around:70,${wide})[highway~"^(footway|cycleway|path)$"];
way(around:60,${wide})[barrier~"^(fence|hedge|wall|retaining_wall)$"];
node(around:90,${wide})[~"^(natural|amenity)$"~"^(tree|bench)$"];
way(around:90,${wide})[natural=tree_row];
nwr(around:500,${wide})[man_made=lighthouse];
);out geom;`;
}

const WIDTHS = { motorway: 14, trunk: 13, primary: 12, secondary: 10, tertiary: 9, service: 4, pedestrian: 4 };

/** Ground that is drawn as a shape of its own. */
const AREAS = { golf_course: 'course', park: 'park', garden: 'park', grass: 'park', pitch: 'pitch', playground: 'playground', beach: 'beach', sand: 'beach', parking: 'parking' };

/** Ways that share end points become closed outlines, without the repeated last point. */
function joinRings(ways) {
  const same = (a, b) => a.lat === b.lat && a.lon === b.lon, left = ways.filter((w) => w.length > 1).map((w) => [...w]), rings = [];
  while (left.length) {
    const ring = left.pop();
    for (let found = true; found && !same(ring[0], ring[ring.length - 1]);) {
      const end = ring[ring.length - 1], k = left.findIndex((w) => same(w[0], end) || same(w[w.length - 1], end));
      found = k >= 0;
      if (found) { const w = left.splice(k, 1)[0]; ring.push(...(same(w[0], end) ? w : w.reverse()).slice(1)); }
    }
    if (ring.length > 3 && same(ring[0], ring[ring.length - 1])) rings.push(ring.slice(0, -1));
  }
  return rings;
}

export function parseOSM(json, project) {
  const out = { buildings: [], roads: [], water: [], woods: [], areas: [], lighthouses: [], paths: [], piers: [], barriers: [], trees: [], benches: [] };
  for (const w of json.elements ?? []) {
    const t = w.tags ?? {}, geo = w.type === 'node' ? [w] : w.geometry?.filter(Boolean) ?? [];
    // Without a recorded height it may be a small harbour light or an old station house, not a tower.
    if (t.man_made === 'lighthouse' && geo.length && parseFloat(t.height) >= 10) {
      const mean = (k) => geo.reduce((a, p) => a + p[k], 0) / geo.length;
      out.lighthouses.push({ ...project({ lat: mean('lat'), lon: mean('lon') }), height: parseFloat(t.height) });
      continue;
    }
    if (w.type === 'node') {
      if (t.natural === 'tree') out.trees.push({ ...project(w), needles: t.leaf_type === 'needleleaved' });
      if (t.amenity === 'bench') out.benches.push({ ...project(w), direction: parseFloat(t.direction) });
      continue;
    }
    if (w.type === 'relation') {
      const rings = (role) => joinRings((w.members ?? []).filter((m) => m.type === 'way' && (m.role || 'outer') === role && m.geometry).map((m) => m.geometry.filter(Boolean)));
      const holes = rings('inner').map((r) => r.map(project));
      for (const r of rings('outer')) {
        const pts = r.map(project), mine = holes.filter((h) => inside(pts, h[0].x, h[0].z));
        if (t.leisure === 'track') { if (mine.length) out.areas.push({ kind: 'track', pts, holes: mine }); } else if (t.natural === 'water') out.water.push({ pts, holes: mine });
      }
      continue;
    }
    if (w.type !== 'way') continue;
    const pts = geo.map(project);
    if (pts.length < 2) continue;
    const closed = geo.length > 3 && geo[0].lat === geo[geo.length - 1].lat && geo[0].lon === geo[geo.length - 1].lon;
    if (t.building) {
      const height = parseFloat(t.height) || parseFloat(t['building:levels']) * 3.2 || (/garage|shed/.test(t.building) ? 3 : 6.5);
      if (pts.length > 3) out.buildings.push({ pts: pts.slice(0, -1), height: Math.min(height, 400) });
    } else if (/^(footway|cycleway|path)$/.test(t.highway)) {
      if (t.tunnel !== 'yes' && t.footway !== 'crossing' && t.area !== 'yes') out.paths.push({ pts, width: t.highway === 'cycleway' ? 3 : 1.8 });
    } else if (t.highway) {
      if (t.tunnel !== 'yes') out.roads.push({ pts, width: WIDTHS[t.highway] ?? 8 });
    } else if (/^(pier|breakwater|groyne)$/.test(t.man_made)) {
      out.piers.push({ kind: t.man_made === 'pier' ? 'pier' : 'rocks', pts: closed ? pts.slice(0, -1) : pts, closed, width: parseFloat(t.width) || (t.man_made === 'pier' ? 2 : 5) });
    } else if (AREAS[t.leisure] || AREAS[t.natural] || AREAS[t.amenity] || AREAS[t.landuse] || t.golf) {
      if (closed && t.leisure === 'pitch' && t.sport === 'american_football') out.areas.push({ kind: 'football', pts: pts.slice(0, -1) });
      else if (closed) out.areas.push({ kind: t.golf ?? AREAS[t.leisure] ?? AREAS[t.natural] ?? AREAS[t.amenity] ?? AREAS[t.landuse], pts: pts.slice(0, -1) });
    } else if (t.natural === 'tree_row') {
      for (let i = 1, left = 0; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z);
        for (; left < l; left += 8) out.trees.push({ x: a.x + ((b.x - a.x) * left) / l, z: a.z + ((b.z - a.z) * left) / l, needles: t.leaf_type === 'needleleaved' });
        left -= l;
      }
    } else if (t.barrier) {
      out.barriers.push({ kind: t.barrier === 'retaining_wall' ? 'wall' : t.barrier, pts, height: Math.min(parseFloat(t.height) || 0, 4) });
    } else if (pts.length > 3 && (/^(water|wood)$/.test(t.natural) || t.landuse === 'forest')) {
      out[t.natural === 'water' ? 'water' : 'woods'].push({ pts });
    }
  }
  return out;
}

/** Everything around the course. `partial` names what is missing when a source fails. */
export const fetchSurroundings = (route) => keptData(`map 2 ${route.geo.map((p) => `${p.lat},${p.lon}`).join(' ')}`, () => gather(route), (map) => !map.partial);

async function gather(route) {
  let more = null; const rich = fetchOSM(route), spare = rich.catch(() => fetchStreets(route).then((m) => { more = m; }, () => {}));
  const [osm, houses, forest] = await Promise.allSettled([rich, fetchBuildings(route), fetchForest(route), spare]);
  if (osm.status === 'rejected' && houses.status === 'rejected') throw osm.reason;
  const map = osm.status === 'fulfilled' ? osm.value : parseOSM({}, route.project);
  if (houses.status === 'fulfilled') map.buildings = houses.value;
  if (forest.status === 'fulfilled') map.woods.push(...forest.value);
  if (more) { Object.assign(map, more); map.plain = true; }
  map.partial = [[osm, map.plain ? 'small details such as benches and fences' : 'roads and parks'], [houses, 'some of the houses'], [forest, 'some of the woods']].filter(([r]) => r.status === 'rejected').map(([r, what]) => `${what} (${r.reason.message})`).join(' or ');
  return map;
}

async function fetchOSM(route) {
  const res = await fetch(ENDPOINT, {
    method: 'POST', body: new URLSearchParams({ data: buildQuery(route.geo) }), signal: AbortSignal.timeout(50000),
  });
  if (!res.ok) throw new Error(`map server answered ${res.status}`);
  const json = await res.json();
  if (json.remark?.includes('error')) throw new Error('map server ran out of time');
  return parseOSM(json, route.project ?? makeProjection(route.geo));
}
