// What is publicly known about each race: when it starts, where the aid stations are, how big the crowd is.
// Sources are listed in README.md. Distances are miles from the start. No runner's data belongs here.
const RACES = [
  { is: /strider half/i, hour: 7, water: [1.8, 4.5, 6.2, 8.5, 10.7, 12.6], field: 2, crowd: 1, about: 'Estabrook Park beer garden start, then out and back on the Oak Leaf Trail. Aid at 1.8, 4.5, 6.2, 8.5, 10.7 and 12.6 miles.' },
  { is: /door county half/i, hour: 10, water: [1, 2, 4, 5, 6, 8, 9, 11, 12], field: 3, crowd: 2, cheer: [2, 11], about: 'Starts and finishes on Shore Road at Nicolet Bay. Through Peninsula State Park, below Eagle Tower and past Eagle Bluff Lighthouse; climbs in miles 4 and 5, then drops towards mile 11. Aid near nine of the mile marks.' },
  { is: /hairpin/i, hour: 8, field: 3, crowd: 2, start: 3, about: 'July 4 in downtown Fish Creek, with flags out and a red, white and blue crowd: up Fish Creek Hill, along Gibraltar Bluff Road and down the hairpin to Cottage Row.', flags: true },
  { is: /bix ?7/i, hour: 8, water: [2, 3, 4, 5, 6], field: 4, crowd: 3, about: 'Up Brady Street Hill from 4th Street, out along Kirkwood Boulevard to McClellan and back. One of the biggest road races in the Midwest, so expect a packed road and a loud one.' },
  { is: /ted miller|ted's run/i, hour: 9, field: 1, crowd: 1, about: 'Paved trails around Case High School, past the football field and the ponds.' },
  { is: /racine turkey trot/i, hour: 9, water: ['finish'], field: 3, crowd: 2, about: 'Thanksgiving morning from Festival Park, along the lakefront and the river. Flat. Water at the finish only.' },
  { is: /lighthouse run.*4/i, hour: 8.25, water: [2], field: 2, crowd: 2, about: 'From Festival Hall over the Main Street bridge and along the lake past North Beach to the zoo and back.' },
  { is: /lighthouse run/i, hour: 8, water: [2, 4, 5, 6, 8], field: 2, crowd: 2, about: 'From Festival Hall over the Main Street bridge, past North Beach and the zoo, by the Prairie School to Wind Point Lighthouse, then home along the lake.' },
  { is: /south shore half/i, hour: 9, water: [2, 4, 6.5, 9, 11], field: 2, crowd: 1, about: 'From the South Shore Park pavilion, out and back on the paved lakefront path.' },
  { is: /hank aaron/i, hour: 8.5, water: [1.5], field: 2, crowd: 2, about: 'Starts beside the ballpark, runs through Three Bridges Park over the Menomonee River and turns for home with the stadium in view.' },
  { is: /candy cane/i, hour: 9, water: [3, 6], field: 2, crowd: 1, festive: true, about: 'A December race on the Oak Leaf Trail, with the national anthem before the start.' },
  { is: /brew city/i, hour: 9, water: [2, 4], field: 2, crowd: 1, about: 'Veterans Park and the lakefront Oak Leaf Trail, past the art museum, with a brat and a beer at the finish.' },
  { is: /guzi/i, hour: 8.5, field: 1, crowd: 1, about: 'Lake Vista Park in Oak Creek, high above Lake Michigan.' },
  { is: /walleye/i, hour: 8.17, water: [2.5], field: 2, crowd: 2, about: 'Part of the Walleye Weekend festival in Lakeside Park since 1980, with the lighthouse at the turn.' },
  { is: /mother.?s day trail/i, hour: 8, water: [4, 8.5], field: 1, crowd: 1, about: 'Wide wood-chip trails through the forest of Nashotah Park, in laps.' },
  { is: /cullen/i, hour: 10, water: [2.5], field: 2, crowd: 1, about: 'A February race of about 600 people from Hoyt Park along the river parkways, with chili at the end.' },
  { is: /madison fall/i, hour: 9, water: [3.1, 6.2], field: 1, crowd: 1, about: 'Three rolling laps from Warner Park, mostly on asphalt.' },
];
/** Races whose published information gives the aid stations; elsewhere they are placed at likely spots. */
export const PUBLISHED = /strider half|door county half|racine turkey trot/i;

export function raceFacts(name) {
  const r = RACES.find((x) => x.is.test(name));
  return r ? { hour: 8, water: [], field: 1, crowd: 1, ...r } : null;
}

/** 0 bare, 1 budding, 2 full leaf, 3 autumn colour, 4 snow: what southern Wisconsin usually looks like. */
export function seasonOf(date) {
  const m = Number(String(date).slice(5, 7)), d = Number(String(date).slice(8, 10)) || 15;
  if (!m) return 'summer';
  if (m === 12 && d > 7 || m < 3) return 'snow';
  if (m === 3 || m === 4 && d < 12 || m === 11 && d > 8 || m === 12) return 'bare';
  if (m === 4 || m === 5 && d < 13) return 'spring';
  return m === 10 || m === 11 || m === 9 && d > 22 ? 'autumn' : 'summer';
}

/** Direction to the sun, x east and z south, for local US Central clock time. */
export function sunAt(date, hour, lat, lon) {
  const [y, m, d] = String(date).split('-').map(Number), day = Date.UTC(y, m - 1, d), first = (mo) => new Date(Date.UTC(y, mo, 1)).getUTCDay();
  const summer = day >= Date.UTC(y, 2, 8 + ((7 - first(2)) % 7)) && day < Date.UTC(y, 10, 1 + ((7 - first(10)) % 7));
  const n = (day - Date.UTC(2000, 0, 1, 12)) / 864e5 + (hour + (summer ? 5 : 6)) / 24, R = Math.PI / 180;
  const g = (357.529 + 0.98560028 * n) * R, q = 280.459 + 0.98564736 * n, l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = 23.439 * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), ha = ((280.46062 + 360.98564737 * n + lon) * R) - ra, f = lat * R;
  return { x: -Math.cos(dec) * Math.sin(ha), y: Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(ha), z: -(Math.cos(f) * Math.sin(dec) - Math.sin(f) * Math.cos(dec) * Math.cos(ha)) };
}
