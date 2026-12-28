# Virtual Run

A first-person view of any GPX route that moves at your treadmill pace, using live data from a Garmin watch.

## Use it

1. Open <https://akusters.github.io/virtual-run/>.
   - **Computer or Android:** use Chrome or Edge.
   - **iPad:** Safari has no Web Bluetooth, so use the free Bluefy browser. Set Auto-Lock to Never while running.
2. Open a race file (below), or a GPX file exported from a Garmin Connect or Strava activity. If the file has times, you race that run: a runner in white on the road and a live gap.
3. Optional: **Load real scenery**. This sends the route's coordinates to the public OpenStreetMap server `overpass-api.de` for buildings and roads, and requests map squares for the area from the [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) data set on AWS for hills, lakes and wide rivers. Golf courses, lighthouses, beaches, parks, paths, piers, breakwaters, fences and mapped trees come from the map data too. Nothing else leaves the browser.
4. Optional: **Preview course** flies over the whole route. Drag along the hill profile to jump to any point.
   Untick **Other people on the course** to run alone.
5. On the watch, open the **Virtual Run** activity and leave it on the pairing screen. Press **Connect**, then start the activity on the watch.
6. Save the run on the watch. The app does not record or upload anything.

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
- `src/main.js`: screens and controls

## Develop

- `npm install`, then `npm run dev` to work on it
- `npm test` runs the unit tests
- `npm run build` writes the published page to `docs/index.html`; commit it to publish

Buildings and forest come from [Overture Maps](https://overturemaps.org), which adds outlines traced from aerial images to OpenStreetMap's buildings, and forest seen by satellite.

A race file can hold earlier runs of the same race: give a race `past: [{ "date": "2024-07-04", "run": [[metres, seconds], ...] }]` and every one of them runs beside you.
