// Real surroundings from OpenStreetMap, through the public Overpass API.
import { makeProjection } from './route.js';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const MAX_OSM_LENGTH = 35000; // metres; longer routes are too heavy for a free public server

export function buildQuery(geo) {
  // `around` accepts a polyline; ~90 points is plenty for a 90 m corridor.
  const every = Math.max(1, Math.ceil(geo.length / 90));
  const line = geo.filter((_, i) => i % every === 0 || i === geo.length - 1)
    .map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(',');
  const wide = line.replace(/([^,]+,[^,]+),([^,]+,[^,]+)(?=,)/g, '$1'); // half the points will do for wide searches
  return `[out:json][timeout:40][maxsize:67108864];(
way(around:90,${line})[building];
way(around:90,${line})[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|pedestrian)$"];
way(around:200,${wide})[~"^(natural|leisure|landuse|amenity)$"~"^(water|wood|forest|beach|sand|park|garden|grass|pitch|playground|parking|golf_course)$"];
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
      if (closed) out.areas.push({ kind: t.golf ?? AREAS[t.leisure] ?? AREAS[t.natural] ?? AREAS[t.amenity] ?? AREAS[t.landuse], pts: pts.slice(0, -1) });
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

export async function fetchSurroundings(route) {
  const res = await fetch(ENDPOINT, {
    method: 'POST', body: new URLSearchParams({ data: buildQuery(route.geo) }), signal: AbortSignal.timeout(50000),
  });
  if (!res.ok) throw new Error(`map server answered ${res.status}`);
  const json = await res.json();
  if (json.remark?.includes('error')) throw new Error('map server ran out of time');
  return parseOSM(json, route.project ?? makeProjection(route.geo));
}
