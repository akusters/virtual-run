# Virtual Run

A first-person view of any GPX route that moves at your treadmill pace, using live data from a Garmin watch.

## Use it

1. Open <https://akusters.github.io/virtual-run/>.
   - **Computer or Android:** use Chrome or Edge.
   - **iPad:** Safari has no Web Bluetooth, so use the free Bluefy browser. Set Auto-Lock to Never while running.
2. Open a race file (below), or a GPX file exported from a Garmin Connect or Strava activity. If the file has times, you race that run: a runner in white on the road and a live gap.
3. Optional: **Load real scenery**. This sends the route's coordinates to the public OpenStreetMap server `overpass-api.de` for buildings and roads, and requests map squares for the area from the [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) data set on AWS for hills, lakes and wide rivers. Golf courses, lighthouses, beaches, parks, paths, piers, breakwaters, fences and mapped trees come from the map data too. Nothing else leaves the browser. Downloads are kept on the device, and after the first time scenery loads by itself.
4. Optional: **Preview course** flies over the whole route. Drag along the hill profile to jump to any point.
   Untick **Other people on the course** to run alone, or **Race day** for an ordinary day instead of the race.
5. On the watch, open the **Virtual Run** activity and leave it on the pairing screen. Press **Connect**, then start the activity on the watch.
6. Save the run on the watch. The app uploads nothing. A finished run can be saved in this browser to race against, and one cut short can be resumed for six hours.

Every course has a pair of flags at each mile (blue) and kilometre (red), with the mile painted on the road. During a run, drag the view to look around. Landmarks are named as you come up to them.

## Speed sources

| Source | Data | Notes |
|---|---|---|
| Garmin watch | Pace, cadence, heart rate | Bluetooth services 0x1814 and 0x180D. Set the speed the treadmill shows and tap **Match** to correct wrist pace. |
| Treadmill | Speed | Needs the Bluetooth Fitness Machine Service (0x1826). A watch can be connected too, for heart rate. |
| Set by hand | You enter it | + and −, or arrow keys. Can be switched to mid-run. |

If the watch offers heart rate but not pace, the app says so and switches to speed set by hand.

## Race file

A JSON file with several races, kept in the browser after it is opened once. It holds GPS tracks and times, so keep it out of any public copy of this app.

```json
{ "format": "virtual-run-races", "races": [
  { "name": "Example 5K", "date": "2025-01-01", "points": [[10.0, 20.0, 5.0, 0], [10.0001, 20.0, 5.2, 4]] }
] }
```

Each point is latitude, longitude, elevation in metres, and seconds since the start.

## Code

- `src/sensors.js`: Bluetooth connection and packet parsing
- `src/route.js`: GPX parsing, smoothing, grade
- `src/run.js`: speed, distance, calibration, signal loss
- `src/osm.js`: OpenStreetMap surroundings
- `src/world.js`: 3D scene
- `src/races.js`, `src/raceday.js`: what is publicly known about each race, and the arches, aid stations, marshals and crowd drawn from it
- `src/people.js`, `src/bodies.js`: poses, and the bodies they move
- `src/landmarks.js`: landmarks drawn on any course that passes them
- `src/places.js`: water, beaches, docks, a bridge and signs built in, so they show even when the map server is down
- `src/sights.js`: more landmarks, and the bridges the courses run under
- `src/sound.js`: footsteps, crowd, wind, water and birds, all synthesized
- `tools/people.py`: builds the files in `src/assets/`
- `src/main.js`: screens and controls

## Develop

- `npm install`, then `npm run dev` to work on it
- `npm test` runs the unit tests
- `npm run build` writes the published page to `docs/index.html`; commit it to publish

If `overpass-api.de` does not answer, streets, paths, parks and car parks come from Overture Maps too.

Buildings and forest come from [Overture Maps](https://overturemaps.org), which adds outlines traced from aerial images to OpenStreetMap's buildings, and forest seen by satellite.

A race file can hold earlier runs of the same race: give a race `past: [{ "date": "2024-01-01", "run": [[metres, seconds], ...] }]` and every one of them runs beside you.

## People

Bodies, skins and hair are built from [MakeHuman](https://static.makehumancommunity.org/) character data, released as CC0 by Data Collection AB, Joel Palmius, Jonas Hauquier and community authors, taken from the `ara3d-data` package.

## Race details

Start times, aid stations and crowds follow what each race publishes: [Strider Half](https://runsignup.com/Race/WI/Milwaukee/StriderHalfMarathon), [Door County Half](https://doorcountyhalfmarathon.com/course/), [Hairpin 5K](https://raceroster.com/events/2026/116428/hairpin-5k), [Bix 7](https://en.wikipedia.org/wiki/Bix_7_Road_Race), [Ted Miller 5K](https://runsignup.com/Race/WI/Racine/TedMillerMemorial5KRun), [Racine Turkey Trot](https://5kevents.raceentry.com/race-reviews/turkey-trot-5k-racine). Where a race does not publish its aid stations, they stand at likely spots and the setup screen says so. Landmark positions come from OpenStreetMap. Seasons follow the calendar, not the weather on the day.

## Landmarks

Positions and outlines come from OpenStreetMap. Shapes follow public descriptions and photographs where there are any: [American Family Field](https://en.wikipedia.org/wiki/American_Family_Field), the [Main Street Bridge](https://en.wikipedia.org/wiki/Main_Street_Bridge_(Racine,_Wisconsin)), [Racine Zoo](https://en.wikipedia.org/wiki/Racine_Zoo), [The Prairie School](https://en.wikipedia.org/wiki/The_Prairie_School_(Wind_Point,_Wisconsin)) and [Eagle Tower](https://dnr.wisconsin.gov/topic/parks/peninsula/tower). Also drawn: the [Shorewood TV tower](https://en.wikipedia.org/wiki/WITI_TV_Tower), downtown Milwaukee from OpenStreetMap's 3D building shapes, the [Hoan Bridge](https://en.wikipedia.org/wiki/Hoan_Bridge), the [Mitchell Park Domes](https://en.wikipedia.org/wiki/Mitchell_Park_Horticultural_Conservatory), [Soo Line 2714](https://www.hmdb.org/m.asp?m=77548), the [Racine Harbor Lighthouse](https://en.wikipedia.org/wiki/Racine_Harbor_Lighthouse_and_Life_Saving_Station), Warner Park's ballpark, the State Capitol, Oak Creek's power plant, and the bridges that cross over each course. Church spires, water towers, the power plant's size, the ballpark's stands and the Hoan Bridge's colour are approximate.

Heights and colours of Racine's Festival Hall and the zoo's Vanishing Kingdom are guesses, and so are all the roadside signs.
