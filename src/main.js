import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { buildRoute, parseGPX, parseRaces, pastPace, raceRoute, sampleRoute } from './route.js';
import { bluetoothSupported, connectSensor } from './sensors.js';
import { fetchSurroundings, MAX_OSM_LENGTH } from './osm.js';
import { PUBLISHED, raceFacts } from './races.js';
import { Run } from './run.js';
import { Sound } from './sound.js';
import { fetchTerrain } from './terrain.js';
import { World } from './world.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`vr.${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`vr.${k}`, JSON.stringify(v)); } catch { return false; } return true; },
};
const MI = { label: 'mi', speed: 'mph', metres: 1609.344 }, KM = { label: 'km', speed: 'km/h', metres: 1000 };

// iPads report themselves as Macs, but Macs have no touch screen.
const IOS = /iPad|iPhone/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

let unit = store.get('metric', false) ? KM : MI;
let route, run, running = false, source = store.get('source', 'watch'), live = {};
const sensors = {}, statusText = {};
const sound = new Sound();
let world;
try { world = new World($('view')); } catch {
  document.body.textContent = 'This browser could not start 3D graphics. Turn on hardware acceleration, or try Chrome or Edge.';
  throw new Error('WebGL unavailable');
}

const clock = (s) => {
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
const pace = (mps) => (mps > 0.4 ? clock(Math.round(unit.metres / mps)) : '–:––');
const toDisplay = (mps) => (mps * 3600) / unit.metres;
const fromDisplay = (v) => (v * unit.metres) / 3600;

/* ---------- setup ---------- */

function showFacts() {
  const climb = unit === MI ? `${Math.round(route.gain * 3.28084)} ft` : `${Math.round(route.gain)} m`;
  $('routeName').textContent = route.name;
  $('routeFacts').textContent = `${(route.length / unit.metres).toFixed(2)} ${unit.label}, ${route.hasElevation ? `${climb} of climbing` : 'no elevation in this file, so it runs flat'}`;
}

let races = [], raceIndex = -1;
function showRaces(list) {
  races = list.map((r) => { const p = r.points; return { ...r, metres: raceLength(p), total: p[p.length - 1][3] - p[0][3] }; }).sort((a, b) => a.metres - b.metres);
  $('races').hidden = !races.length;
  $('races').replaceChildren(...races.map((r, i) => {
    const b = document.createElement('button'), n = document.createElement('span'), f = document.createElement('span');
    n.textContent = `${r.name}, ${String(r.date).slice(0, 4)}`;
    f.textContent = `${r.past?.length ? `${r.past.length + 1} runs, ` : ''}${(r.metres / unit.metres).toFixed(1)} ${unit.label}, ${clock(r.total)}`;
    b.append(n, f); b.setAttribute('aria-pressed', i === raceIndex);
    b.onclick = () => pickRace(i);
    return b;
  }));
}
function raceLength(p) {
  let m = 0;
  for (let i = 1; i < p.length; i++) m += Math.hypot(p[i][0] - p[i - 1][0], (p[i][1] - p[i - 1][1]) * Math.cos(p[i][0] * Math.PI / 180)) * 111195;
  return m;
}
function pickRace(i) {
  try {
    const r = raceRoute(races[i]);
    r.past = [...store.get(`mine.${key(r)}`, []).map((m) => ({ date: m.date, label: m.label, pace: pastPace(m.run, r.length) })).filter((m) => m.pace), ...r.past];
    setRoute(r); markRace(i);
    $('routeNote').textContent = `${who()} Loading real scenery asks OpenStreetMap and two Amazon-hosted map services about this course.`;
    if (store.get('scenery', false)) $('map').onclick(); // they chose it before, and kept downloads open at once
  } catch (err) { $('routeNote').textContent = err.message; }
}
const SHIRTS = ['#f4f5f6', '#5aa9f0', '#ffd23f', '#ff7a59', '#6fd08c', '#c79bf2', '#ff9ecb', '#9fe3e0'];
const year = (date) => date.slice(0, 4), key = (r) => `${r.name} ${r.date ?? ''}`;
/** The recorded runs to race: the one the course came from first, then the rest, newest first. */
function rivals() {
  if (!route.ghost) return [];
  const all = [{ date: route.date ?? '', pace: route.ghost }, ...(store.get('allPast', true) ? route.past ?? [] : [])];
  return all.slice(0, SHIRTS.length).map((r, i) => ({ ...r, year: r.label ?? year(r.date), color: SHIRTS[i] }));
}
let selves = [];
function setSelves() {
  selves = rivals();
  world.setSelves(selves.map(({ year: y, color }) => ({ year: y, color })));
  $('pastRow').hidden = !route.past?.length;
}
const who = () => (selves.length > 1
  ? `You race ${selves.length} of you, each with a year tag: ${selves.map((s) => `${s.year} in ${clock(s.pace.total)}`).join(', ')}.`
  : `You race your own ${clock(route.ghost?.total ?? 0)}, shown as the runner in white.`);

function markRace(i) {
  raceIndex = i; store.set('race', i);
  [...$('races').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
}

function setRoute(r) {
  world.load(r); // first, so a bad file leaves the current route in place
  route = r;
  setSelves();
  showFacts();
  $('map').hidden = !r.geo; $('map').disabled = false;
  const facts = r.date ? raceFacts(r.name) : null; $('dayRow').hidden = !facts; $('about').hidden = !facts; $('about').textContent = facts ? `${facts.about}${facts.water.length && !PUBLISHED.test(r.name) ? ' Aid stations here are at likely spots, because the race does not publish theirs.' : ''}` : '';
  offerResume();
}

$('file').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    if (text.trimStart().startsWith('{')) {
      const list = parseRaces(text);
      raceIndex = -1; showRaces(list); pickRace(0);
      if (!store.set('races', list)) $('routeNote').textContent = 'Races loaded, but this browser would not save them, so open the file again next time.';
      e.target.value = '';
      return;
    }
    setRoute(buildRoute(parseGPX(text))); markRace(-1);
    $('routeNote').textContent = 'Route loaded. Loading real scenery sends its coordinates to OpenStreetMap, and its general area to two Amazon-hosted map services.';
  } catch (err) { $('routeNote').textContent = err.message; }
  e.target.value = '';
};

$('map').onclick = async () => {
  const target = route;
  $('map').disabled = true;
  $('routeNote').textContent = 'Loading hills, water, buildings and roads. This can take up to a minute.';
  // Two separate services: show whatever arrives, even if the other one fails.
  const land = target.terrain ? Promise.resolve(target.terrain) : fetchTerrain(target);
  const town = target.map && !target.map.partial ? Promise.resolve(target.map)
    : target.length > MAX_OSM_LENGTH ? Promise.reject(new Error('routes over 35 km are too long')) : fetchSurroundings(target);
  land.then((terrain) => {
    if (route !== target || target.terrain) return;
    target.terrain = terrain; showWorld();
    $('routeNote').textContent = `Real hills${terrain.hasWater ? ' and water' : ''} added. Still loading buildings and roads.`;
  }).catch(() => {});
  const [a, b] = await Promise.allSettled([land, town]);
  if (route !== target) return;
  if (b.status === 'fulfilled' && target.map !== b.value) { const again = target.map; target.map = b.value; if (again) showWorld(); else world.setMap(target.map); }
  if (target.terrain || target.map) store.set('scenery', true);
  const got = [], missing = [];
  if (target.terrain) got.push(`real hills${target.terrain.hasWater ? ' and water' : ''}`); else missing.push(`hills and water (${a.reason.message})`);
  if (target.map) got.push(`${target.map.buildings.length} buildings and ${target.map.roads.length} roads${extras(target.map)}`); else missing.push(`buildings and roads (${b.reason.message})`);
  if (b.status === 'fulfilled' && target.map.partial) missing.push(target.map.partial);
  $('routeNote').textContent = `${got.length ? `Added ${got.join(', ')}. ` : ''}${missing.length ? `Could not load ${missing.join(' or ')}. Tap again to retry.` : ''}`.trim();
  $('map').disabled = !missing.length;
};

function extras(map) {
  const has = (k) => map.areas.some((s) => s.kind === k), list = [has('course') && 'a golf course', has('beach') && 'beach', has('park') && 'parks', map.piers.length && 'piers and breakwaters', map.paths.length && 'paths', map.woods.length && 'woods', map.trees.length && `${map.trees.length} mapped trees`].filter(Boolean);
  return list.length ? `, plus ${list.join(', ')}` : '';
}

function showWorld() {
  world.load(route, route.terrain);
  world.selvesKey = null; world.setSelves(selves.map(({ year: y, color }) => ({ year: y, color })));
  if (route.map) world.setMap(route.map);
}

const HELP = {
  watch: 'On the watch, open the Virtual Run activity and leave it on the pairing screen. Then connect here.',
  treadmill: 'For treadmills with Bluetooth (FTMS). Speed comes straight from the belt.',
  manual: 'Match the speed on your treadmill with the + and − buttons.',
};

function setSource(s) {
  source = s; store.set('source', s);
  for (const b of document.querySelectorAll('[data-source]')) b.setAttribute('aria-pressed', b.dataset.source === s);
  $('sourceHelp').textContent = HELP[s];
  $('connectRow').hidden = s === 'manual' || !bluetoothSupported();
  $('connect').textContent = sensors[s] ? 'Connect a different device' : 'Connect';
  $('sensorNote').textContent = s === 'manual' ? '' : bluetoothSupported() ? statusText[s] ?? ''
    : IOS ? 'Safari cannot reach your watch. Install the free Bluefy browser from the App Store and open this same address in it.'
      : 'This browser has no Bluetooth access. Use Chrome or Edge on a computer or Android device.';
  if (run && run.source !== s) {
    run.source = s;
    // Carry on at the current pace, or the last hand-set speed if the signal has already died.
    if (s === 'manual') run.manualSpeed = run.speed > 0.5 ? fromDisplay(limit(toDisplay(run.speed))) : store.get('manualSpeed', fromDisplay(unit === MI ? 6 : 10));
  }
  syncControls();
}
for (const b of document.querySelectorAll('[data-source]')) b.onclick = () => setSource(b.dataset.source);

async function connect(showAll) {
  const type = source;
  const note = (t) => { statusText[type] = t; if (source === type) $('sensorNote').textContent = t; };
  $('connect').disabled = $('connectAll').disabled = true;
  try {
    let name = 'Device';
    const link = await connectSensor({
      type, showAll,
      onData(s) {
        const now = performance.now();
        if (s.speed !== undefined) run?.reading(type, s.speed, now), live[type] = { v: s.speed, at: now };
        if (s.hr !== undefined) live.hr = { v: s.hr, at: now };
        if (s.cadence !== undefined) live.cadence = { v: s.cadence, at: now };
      },
      onStatus(state, kinds) {
        if (state === 'connecting') note('Connecting…');
        if (state === 'retrying') note('No luck yet. Trying again…');
        if (state === 'reconnecting') note(`${name} dropped out. Reconnecting…`);
        if (state === 'lost') note(`${name} could not be reached. Connect again.`);
        if (state !== 'connected') return;
        if (type === 'watch' && !kinds.includes('pace')) {
          setSource('manual');
          $('sensorNote').textContent = 'The watch is sending heart rate only, not pace, so speed is set by hand. To retry, restart Virtual Run on the watch and connect again.';
          statusText.watch = 'Connected for heart rate only.';
        } else note(`${name} connected.`);
      },
    });
    name = link.name;
    sensors[type]?.disconnect();
    sensors[type] = link;
    if (source === type) note(`${name} connected. Start moving to see your pace.`);
  } catch (err) {
    const why = err.message ? ` Reason given: ${err.message}.`.replace('..', '.') : ' The browser gave no reason.';
    if (err.stage === 'pick') {
      note(err.name === 'NotFoundError' || /cancel/i.test(err.message) ? 'No device chosen.'
        : err.message === '2' ? `No device was chosen, or Bluetooth is off or not allowed for this browser. If no list opened, check Bluetooth in the iPad’s Settings. If the ${type} was not in the list, try “${$('connectAll').textContent.trim()}”.`
        : `Could not get a device from the list.${why} Check that this browser is allowed to use Bluetooth in the iPad’s Settings, then try “${$('connectAll').textContent.trim()}”.`);
    } else note(`Found the ${type}, but could not connect to it.${why} ${type === 'watch' ? 'Close Virtual Run on the watch, open it again, and retry from its pairing screen.' : 'Turn it off and on, then retry.'}`);
  }
  $('connect').disabled = $('connectAll').disabled = false;
}
$('connect').onclick = () => connect(false);
$('connectAll').onclick = () => connect(true);

$('metric').checked = unit === KM;
$('metric').onchange = (e) => {
  unit = e.target.checked ? KM : MI; store.set('metric', e.target.checked);
  showFacts(); showRaces(races); offerResume();
};
$('steady').checked = store.get('steady', matchMedia('(prefers-reduced-motion: reduce)').matches);
$('steady').onchange = (e) => { store.set('steady', e.target.checked); world.motion = !e.target.checked; };
world.motion = !$('steady').checked;
$('allPast').checked = store.get('allPast', true);
$('allPast').onchange = (e) => { store.set('allPast', e.target.checked); setSelves(); $('routeNote').textContent = who(); };
$('raceday').checked = world.racing = store.get('raceday', true);
$('raceday').onchange = (e) => { store.set('raceday', e.target.checked); world.racing = e.target.checked; showWorld(); };
$('sound').checked = store.get('sound', true);
$('sound').onchange = (e) => { store.set('sound', e.target.checked); };
$('company').checked = world.company = store.get('company', true);
$('company').onchange = (e) => { store.set('company', e.target.checked); world.company = e.target.checked; };

/* ---------- running ---------- */

let wakeLock;
const keepAwake = async () => { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not critical */ } };
document.addEventListener('visibilitychange', () => { if ((running || tour) && !document.hidden) keepAwake(); });

const credits = () => [route.map && 'Map data © OpenStreetMap contributors. Buildings and woods: Overture Maps Foundation', route.terrain && 'Elevation: Terrain Tiles, USGS 3DEP and others'].filter(Boolean).join('. ');

/* ---------- course preview ---------- */

let tour = null;
$('preview').onclick = () => {
  // About a minute and a half for any course, within a speed the scenery can keep up with.
  tour = { d: 0, playing: true, speed: Math.max(45, Math.min(130, route.length / 90)), rate: 1, jump: true, seen: 0 };
  document.body.classList.replace('setup', 'preview');
  $('tourName').textContent = route.name; $('tourRate').textContent = 'Speed 1×';
  $('tourPlay').focus({ preventScroll: true }); keepAwake();
};
function endTour() {
  if (!tour) return;
  tour = null; world.flying(false); wakeLock?.release(); wakeLock = null;
  document.body.classList.replace('preview', 'setup'); $('preview').focus({ preventScroll: true });
}
$('tourExit').onclick = endTour;
$('tourPlay').onclick = () => {
  if (tour.d >= route.length) { tour.d = 0; tour.jump = true; tour.playing = true; } else tour.playing = !tour.playing;
};
$('tourRate').onclick = () => { tour.rate = { 1: 2, 2: 0.5, 0.5: 1 }[tour.rate]; $('tourRate').textContent = `Speed ${tour.rate === 0.5 ? '½' : tour.rate}×`; };
$('seek').oninput = (e) => { if (tour) { tour.d = (e.target.value / 1000) * route.length; tour.jump = true; } };

function flyTour(dt, now) {
  if (tour.playing) {
    tour.d = Math.min(route.length, tour.d + tour.speed * tour.rate * Math.min(dt, 0.1));
    if (tour.d >= route.length) tour.playing = false;
  }
  world.placeSelves(null); world.hover(tour.d, dt, tour.jump); tour.jump = false;
  if (now - tour.seen < 60) return; // the numbers need not change every frame
  tour.seen = now;
  const spot = route.at(Math.min(tour.d, route.length - 0.01));
  $('tourDist').textContent = (tour.d / unit.metres).toFixed(2); $('tourUnit').textContent = `of ${(route.length / unit.metres).toFixed(2)} ${unit.label}`;
  $('tourHigh').hidden = $('tourSteep').hidden = !route.hasElevation;
  $('tourElev').textContent = Math.round(spot.y * (unit === MI ? 3.28084 : 1)); $('tourElevUnit').textContent = unit === MI ? 'ft elevation' : 'm elevation';
  $('tourGrade').textContent = `${(Math.round(route.grade(tour.d, 60) * 2) / 2).toFixed(1)}%`;
  $('tourPlay').textContent = tour.playing ? 'Pause' : tour.d >= route.length ? 'Replay' : 'Play';
  $('tourCredit').textContent = credits() || 'Showing invented scenery. Tap Load real scenery in setup first to see the real lake, hills, buildings and roads.';
  if (document.activeElement !== $('seek') || tour.playing) $('seek').value = Math.round((tour.d / route.length) * 1000);
  $('seek').setAttribute('aria-valuetext', `${(tour.d / unit.metres).toFixed(1)} ${unit.label}`);
  drawProfile($('tourProfile'), tour.d, []); drawPlan();
}

/** The whole course from straight above, north up. */
function drawPlan() {
  const c = $('plan'), k = Math.min(devicePixelRatio, 2), S = c.clientWidth, g = c.getContext('2d');
  if (c.width !== Math.round(S * k)) c.width = c.height = Math.round(S * k);
  if (tour.box?.route !== route) {
    const b = { route, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (let i = 0; i < route.n; i++) { b.x0 = Math.min(b.x0, route.x[i]); b.x1 = Math.max(b.x1, route.x[i]); b.z0 = Math.min(b.z0, route.z[i]); b.z1 = Math.max(b.z1, route.z[i]); }
    tour.box = b;
  }
  const { x0, x1, z0, z1 } = tour.box, f = (S - 36) / Math.max(x1 - x0, z1 - z0, 1), X = (x) => S / 2 + (x - (x0 + x1) / 2) * f, Y = (z) => S / 2 + (z - (z0 + z1) / 2) * f;
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, S, S); g.lineJoin = g.lineCap = 'round';
  const trace = (to, colour, width) => {
    g.strokeStyle = colour; g.lineWidth = width; g.beginPath();
    for (let i = 0; i < to; i += 4) g.lineTo(X(route.x[i]), Y(route.z[i]));
    const p = route.at(Math.min((to - 1) * route.step, route.length - 0.01)); g.lineTo(X(p.x), Y(p.z)); g.stroke();
  };
  trace(route.n, 'rgb(183 200 204 / .6)', 3);
  trace(Math.max(1, Math.min(route.n, Math.floor(tour.d / route.step) + 1)), '#ff8a4c', 4);
  const p = route.at(Math.min(tour.d, route.length - 0.01));
  g.fillStyle = '#f4f1e8'; g.beginPath(); g.arc(X(p.x), Y(p.z), 7, 0, 7); g.fill();
}

/* ---------- the run ---------- */

/** A run cut short by a reload or a crash can be picked up again for a few hours. */
const unfinished = () => { const s = store.get('unfinished', null); return s && s.key === key(route) && Date.now() - s.at < 6 * 36e5 && s.distance > 100 && s.distance < route.length ? s : null; };
function offerResume() {
  const s = unfinished(); $('resume').hidden = !s;
  if (s) $('resume').textContent = `Resume at ${(s.distance / unit.metres).toFixed(2)} ${unit.label}`;
}
let savedAt = 0;
function remember(now) {
  const t = run.track, last = t[t.length - 1];
  if (run.time - last[1] >= 5 && run.distance > last[0]) t.push([Math.round(run.distance * 10) / 10, Math.round(run.time * 10) / 10]);
  if (now - savedAt > 5000 && run.distance > 100) { savedAt = now; store.set('unfinished', { key: key(route), at: Date.now(), distance: run.distance, time: run.time, track: t }); }
}

$('resume').onclick = () => begin(unfinished());
$('start').onclick = () => begin(null);
function begin(from) {
  run = new Run(route.length); run.track = [[0, 0]];
  if (from) Object.assign(run, { distance: from.distance, time: from.time, track: from.track });
  if ($('sound').checked) sound.start();
  run.source = source; run.calibration = store.get('calibration', 1);
  run.manualSpeed = source === 'manual' ? store.get('manualSpeed', fromDisplay(unit === MI ? 6 : 10)) : 0;
  $('credit').hidden = !route.map && !route.terrain;
  $('credit').textContent = credits();
  belt = null; $('full').hidden = !document.fullscreenEnabled;
  running = true; shownGrade = null; world.look = null;
  document.body.classList.remove('setup');
  $('pause').textContent = 'Pause';
  syncControls(); layout(); keepAwake();
}

const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

function finish() {
  running = false; wakeLock?.release(); wakeLock = null; sound.stop(); store.set('unfinished', null); $('resume').hidden = true;
  $('keep').hidden = !(run.finished && route.ghost); $('keep').disabled = false; $('keep').textContent = 'Save to race against';
  if (document.fullscreenElement) document.exitFullscreen();
  $('doneTitle').textContent = run.finished ? 'Route finished' : 'Run ended';
  $('doneFacts').textContent = `${(run.distance / unit.metres).toFixed(2)} ${unit.label} in ${clock(run.time)}, averaging ${pace(run.time ? run.distance / run.time : 0)} per ${unit === MI ? 'mile' : 'km'}`;
  if (run.finished && selves.length > 1) {
    const field = [...selves.map((r) => ({ name: r.year, t: r.pace.total })), { name: 'today', t: run.time }].sort((a, b) => a.t - b.t);
    $('doneFacts').textContent += `. You came ${nth(field.findIndex((f) => f.name === 'today') + 1)} of ${field.length}: ${field.map((f) => `${f.name} ${clock(f.t)}`).join(', ')}.`;
  } else if (run.finished && route.ghost) {
    const gap = Math.round(route.ghost.total - run.time);
    $('doneFacts').textContent += gap ? `. That is ${clock(Math.abs(gap))} ${gap > 0 ? 'faster' : 'slower'} than your recorded ${clock(route.ghost.total)}.` : '. You matched your recorded time exactly.';
  }
  $('doneNote').textContent = run.source === 'watch' ? 'Now stop and save the activity on your watch. That is the copy that syncs to Garmin Connect.' : 'If your watch is recording, save it there.';
  $('done').showModal();
}
$('keep').onclick = () => {
  const now = new Date(), name = `mine.${key(route)}`, label = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const mine = { date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`, label, run: [...run.track.filter((p) => p[1] < run.time - 1), [run.length, run.time]] };
  const ok = store.set(name, [mine, ...store.get(name, [])].slice(0, 3)); $('keep').disabled = true;
  $('keep').textContent = ok ? 'Saved' : 'This browser would not save it';
  if (ok) { route.past = [{ date: mine.date, label, pace: pastPace(mine.run, route.length) }, ...(route.past ?? [])]; setSelves(); }
};
$('end').onclick = finish;
$('again').onclick = () => $('done').close();
$('done').onclose = () => { run = null; document.body.classList.add('setup'); setSource(source); };
$('pause').onclick = () => { run.paused = !run.paused; $('pause').textContent = run.paused ? 'Resume' : 'Pause'; };
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());

let belt = null; // treadmill display speed being entered in watch mode, in display units
const limit = (v) => Math.max(0, Math.min(unit === MI ? 15 : 24, Math.round(v * 10) / 10));
function nudge(by) {
  if (!running || run.source === 'treadmill') return;
  if (run.source === 'watch') belt = limit((belt ?? toDisplay(run.speed)) + (belt === null ? 0 : by));
  else {
    run.manualSpeed = fromDisplay(limit(toDisplay(run.manualSpeed) + by));
    if (run.manualSpeed) store.set('manualSpeed', run.manualSpeed);
  }
  syncControls();
}
$('slower').onclick = () => nudge(-0.1);
$('faster').onclick = () => nudge(0.1);
addEventListener('keydown', (e) => {
  if (tour && e.key === 'Escape') endTour();
  if (tour && e.key === ' ' && e.target.tagName !== 'BUTTON') { $('tourPlay').click(); e.preventDefault(); }
  if (!running || e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { nudge(e.key === 'ArrowUp' ? 0.1 : -0.1); e.preventDefault(); }
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { $('pause').click(); e.preventDefault(); }
});

function syncControls() {
  if (!run) return;
  const manual = run.source === 'manual', watch = run.source === 'watch';
  $('slower').hidden = $('faster').hidden = $('setSpeed').hidden = !manual && !watch;
  $('beltLabel').hidden = $('match').hidden = !watch;
  $('swap').hidden = manual && !sensors.watch;
  $('swap').textContent = manual ? 'Use watch' : 'Set by hand';
  const v = manual ? toDisplay(run.manualSpeed) : belt;
  $('setSpeed').textContent = `${v === null ? '–.–' : v.toFixed(1)} ${unit.speed}`;
}

// Wrist pace drifts on a treadmill, so scale it to what the belt really does.
let flash = null;
$('match').onclick = () => {
  const ok = belt !== null && run.matchTo(fromDisplay(belt), performance.now());
  if (ok) store.set('calibration', run.calibration);
  flash = { until: performance.now() + 4000, text: ok ? `Watch speed adjusted ${run.calibration >= 1 ? '+' : '−'}${Math.abs((run.calibration - 1) * 100).toFixed(0)}%` : 'Set the speed your treadmill shows, then tap Match while running' };
  syncControls();
};
// Change speed source mid-run without losing distance.
$('swap').onclick = () => setSource(run.source === 'manual' ? 'watch' : 'manual');

let shownGrade = null, gradeAt = 0;
function updateHud(now) {
  $('pace').textContent = pace(run.speed); $('paceUnit').textContent = `/${unit.label}`;
  $('dist').textContent = (run.distance / unit.metres).toFixed(2);
  $('distUnit').textContent = `of ${(route.length / unit.metres).toFixed(2)} ${unit.label}`;
  $('time').textContent = clock(run.time);
  $('gapStat').hidden = !route.ghost;
  if (route.ghost) {
    // Against several, show the next one to catch, or the closest chaser when leading.
    const gaps = selves.map((r) => ({ r, by: r.pace.timeAt(run.distance) - run.time })).sort((a, b) => a.by - b.by), ahead = gaps.filter((g) => g.by < 0);
    const near = ahead[ahead.length - 1] ?? gaps[0], gap = Math.round(near.by);
    $('gap').textContent = clock(Math.abs(gap));
    $('gapLabel').textContent = `${near.by < 0 ? 'behind' : 'ahead'}${selves.length > 1 ? `${near.by < 0 ? '' : ' of'} ${near.r.year}, ${nth(ahead.length + 1)} of ${selves.length + 1}` : ''}`;
    $('gapStat').classList.toggle('behind', near.by < 0);
  }
  for (const [k, id] of [['hr', 'hr'], ['cadence', 'cad']]) {
    const fresh = live[k] && now - live[k].at < 6000 && live[k].v > 0;
    $(`${id}Stat`).hidden = !fresh;
    if (fresh) $(id).textContent = live[k].v;
  }
  // Half-percent steps, looking ahead a little, and never changing more than every 10 s.
  const g = Math.max(0, Math.min(15, Math.round(route.grade(run.distance + 10, 60) * 2) / 2));
  if (shownGrade === null || (g !== shownGrade && now - gradeAt > 10000)) {
    gradeAt = shownGrade === null ? -Infinity : now; shownGrade = g;
    $('grade').textContent = `${g.toFixed(1)}%`;
  }
  $('incline').classList.toggle('changed', now - gradeAt < 4000);
  $('incline').hidden = !route.hasElevation;
  if (flash && now > flash.until) flash = null;
  const text = run.paused ? 'Paused' : flash?.text
    ?? (run.signalLost(now) ? (sensors[run.source] ? (run.distance ? 'Signal lost. Waiting for your pace.' : 'Waiting for pace. Start the activity on your device.') : 'No sensor connected. Tap Set by hand, or end the run to connect one.') : null);
  $('alert').hidden = !text;
  if (text && $('alert').textContent !== text) $('alert').textContent = text;
  drawProfile($('profile'), run.distance, selves.map((r) => [r.pace.distanceAt(run.time), selves.length > 1 ? r.color : '#ff8a4c']));
}

/** Hill profile, filled up to `done`, with a hollow marker for each recorded runner. */
function drawProfile(c, done, others) {
  const k = Math.min(devicePixelRatio, 2), W = c.clientWidth, H = c.clientHeight, g = c.getContext('2d');
  if (c.width !== Math.round(W * k)) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
  let lo = Infinity, hi = -Infinity;
  for (const y of route.y) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const span = Math.max(hi - lo, 25), Y = (d) => H - 12 - ((route.at(Math.min(d, route.length - 0.01)).y - lo) / span) * (H - 34);
  const path = (to) => {
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= to; x += 3) g.lineTo(x, Y((x / W) * route.length));
    g.lineTo(to, Y((to / W) * route.length)); g.lineTo(to, H); g.fill();
  };
  g.fillStyle = 'rgb(183 200 204 / .32)'; path(W);
  const x = (done / route.length) * W;
  g.fillStyle = '#ff8a4c'; path(x);
  for (const [gd, color] of [...others].reverse()) {
    const gx = (gd / route.length) * W;
    g.strokeStyle = color; g.lineWidth = 3; g.beginPath(); g.arc(Math.max(9, Math.min(W - 9, gx)), Y(gd), 8, 0, 7); g.stroke();
  }
  g.fillStyle = '#f4f1e8'; g.beginPath(); g.arc(Math.max(9, Math.min(W - 9, x)), Y(done), 8, 0, 7); g.fill();
}

function layout() { world.resize(innerWidth, innerHeight); }
addEventListener('resize', layout);

// Drag anywhere on the view to look around; it swings back to the road when let go.
const view = $('view') ?? document.querySelector('canvas'); let finger = null;
view.addEventListener('pointerdown', (e) => { if (running) { finger = [e.pointerId, e.clientX, e.clientY]; view.setPointerCapture?.(e.pointerId); } });
view.addEventListener('pointermove', (e) => { if (finger?.[0] === e.pointerId) { world.glance(e.clientX - finger[1], e.clientY - finger[2], true); finger = [e.pointerId, e.clientX, e.clientY]; } });
for (const kind of ['pointerup', 'pointercancel']) view.addEventListener(kind, () => { finger = null; world.glance(0, 0, false); });

/** Name the places the course goes by. */
let sightAt = -1e9, lookedAt = 0;
function showSight(now) {
  if (now - lookedAt > 700) {
    lookedAt = now; const s = now - sightAt > 6500 && world.passing(run.distance);
    if (s) { sightAt = now; $('sight').textContent = s.side === 'ahead' ? `${s.name} ahead` : `${s.name} on your ${s.side}`; }
  }
  $('sight').hidden = now - sightAt > 6500;
}

let last = performance.now(), idle = 0, lastStep = 0;
function frame(now) {
  // Cap the step so a hidden tab does not leap forward in one frame.
  const dt = Math.min(1, Math.max(0, (now - last) / 1000)); last = now;
  if (running) {
    run.tick(dt, now);
    const cad = live.cadence && now - live.cadence.at < 6000 ? live.cadence.v : 0;
    world.placeSelves(selves.map((r) => r.pace.distanceAt(run.time)), run.time);
    world.render(run.distance, run.paused ? 0 : run.speed, cad, dt);
    updateHud(now); remember(now); showSight(now);
    const step = Math.floor(world.stride / Math.PI); if (step !== lastStep && run.speed > 0.4) sound.footstep(step % 2 === 0, run.speed); lastStep = step;
    sound.update(run.speed, world.company ? world.day?.loud ?? 0 : 0, world.shore ?? 0, world.season === 'spring' || world.season === 'summer');
    if (run.finished) finish();
  } else if (tour) {
    flyTour(dt, now);
  } else if (!run) {
    // Slow drift along the route behind the setup panel.
    if (world.motion) idle = (idle + dt * 1.2) % route.length;
    world.placeSelves(null);
    world.render(idle, 0, 0, dt, 12);
  }
  requestAnimationFrame(frame);
}

document.fonts.load('700 104px "Barlow Condensed"').catch(() => {}).then(() => {
  setRoute(sampleRoute()); setSource(source); layout();
  const last = store.get('race', -1);
  try { showRaces(store.get('races', [])); } catch { races = []; $('races').hidden = true; }
  if (races[last]) pickRace(last);
  requestAnimationFrame(frame);
});
