// Real surroundings from OpenStreetMap, through the public Overpass API.
import { makeProjection } from './route.js';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const MAX_OSM_LENGTH = 35000; // metres; longer routes are too heavy for a free public server

export function buildQuery(geo) {
  // `around` accepts a polyline; ~100 points is plenty for a 90 m corridor.
  const every = Math.max(1, Math.ceil(geo.length / 100));
  const line = geo.filter((_, i) => i % every === 0 || i === geo.length - 1)
    .map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(',');
  const wide = line.replace(/([^,]+,[^,]+),([^,]+,[^,]+)(?=,)/g, '$1'); // half the points will do for wide searches
  return `[out:json][timeout:40][maxsize:67108864];(
way(around:90,${line})[building];
way(around:90,${line})[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|pedestrian)$"];
way(around:200,${wide})[natural~"^(water|wood)$"];
way(around:200,${wide})[landuse=forest];
way(around:250,${wide})[golf~"^(fairway|green|tee|bunker)$"];
way(around:120,${wide})[leisure=golf_course];
nwr(around:500,${wide})[man_made=lighthouse];
);out geom;`;
}

const WIDTHS = { motorway: 14, trunk: 13, primary: 12, secondary: 10, tertiary: 9, service: 4, pedestrian: 4 };

export function parseOSM(json, project) {
  const out = { buildings: [], roads: [], water: [], woods: [], golf: [], lighthouses: [] };
  for (const w of json.elements ?? []) {
    const t = w.tags ?? {}, geo = w.type === 'node' ? [w] : w.geometry?.filter(Boolean) ?? [];
    // Without a recorded height it may be a small harbour light or an old station house, not a tower.
    if (t.man_made === 'lighthouse' && geo.length && parseFloat(t.height) >= 10) {
      const mean = (k) => geo.reduce((a, p) => a + p[k], 0) / geo.length;
      out.lighthouses.push({ ...project({ lat: mean('lat'), lon: mean('lon') }), height: parseFloat(t.height) });
      continue;
    }
    if (w.type !== 'way') continue;
    const pts = geo.map(project);
    if (pts.length < 2) continue;
    if (t.building) {
      const height = parseFloat(t.height) || parseFloat(t['building:levels']) * 3.2 || (/garage|shed/.test(t.building) ? 3 : 6.5);
      if (pts.length > 3) out.buildings.push({ pts: pts.slice(0, -1), height: Math.min(height, 400) });
    } else if (t.highway) {
      if (t.tunnel !== 'yes') out.roads.push({ pts, width: WIDTHS[t.highway] ?? 8 });
    } else if (t.golf || t.leisure === 'golf_course') {
      if (pts.length > 3) out.golf.push({ kind: t.golf ?? 'course', pts: pts.slice(0, -1) });
    } else if (pts.length > 3) {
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
