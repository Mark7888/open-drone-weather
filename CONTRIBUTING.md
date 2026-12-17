# Contributing to OpenDroneWeather

Thanks for wanting to help! Bug reports, feature ideas and pull requests are all welcome.

- **Found a bug or have an idea?** [Open an issue](https://github.com/Mark7888/open-drone-weather/issues). For bugs, include your phone model, the app version (Settings → About) and the steps that trigger it.
- **Want to change something bigger?** Open an issue first, so we can agree on the approach before you put time into it.

## Tech stack

| | |
|---|---|
| Framework | [Expo](https://expo.dev) (React Native) with Expo Router |
| Language | TypeScript |
| State | [Zustand](https://github.com/pmndrs/zustand) |
| Weather data | [Open-Meteo](https://open-meteo.com): free, no API key needed |
| Place search | [Nominatim / OpenStreetMap](https://nominatim.org) |
| Map | [MapLibre React Native](https://github.com/maplibre/maplibre-react-native) with [OpenFreeMap](https://openfreemap.org) tiles: no API key needed |
| Sun times | [suncalc](https://github.com/mourner/suncalc) |
| Animations | react-native-reanimated + react-native-gesture-handler |
| Storage | expo-secure-store / expo-file-system |

## Getting started

You need [Node.js](https://nodejs.org) (LTS) and npm.

```bash
npm install
```

```bash
npx expo start
```

Scan the QR code with the Expo Go app, or press `a` / `i` to open it in an Android emulator or iOS simulator.

The Map tab uses MapLibre, which is native code that Expo Go doesn't include, so in Expo Go the tab only shows a notice. To work on the map, run a development build instead (needs the Android SDK, or Xcode for iOS):

```bash
npx expo run:android
```

## Building an APK

Builds use [EAS](https://docs.expo.dev/build/introduction/). To build a debug APK on your machine (needs the Android SDK and an Expo account):

```bash
npx eas build --local --platform android --profile debug
```

`build.sh` does the same and names the file after the version in `app.json`.

CI (`.github/workflows/build.yml`) builds a debug APK for every pull request. Pushing a `vX.Y.Z` tag that matches the version in `app.json` publishes a GitHub Release.

## Project layout

```
app/            Screens (Expo Router): forecast, map, day detail, drones, settings, location search
components/map/ Weather map screen, hour slider and legend
lib/api/        Open-Meteo and Nominatim clients
lib/calc/       Flight score and sun-time calculations
lib/cache/      Offline forecast and map caches
lib/map/        Weather map grid, loading within the API limits, colour scales
store/          Zustand stores (settings, drones, locations, weather)
constants/      Scoring weights and thresholds, built-in drone presets
theme/          Light and dark colours
locales/        Translations, one JSON file per language
lib/i18n/       Loads the translations and picks the user's language
```

## Adding a language

Every string the app shows comes from a JSON file in `locales/`. To add a language, copy `locales/en.json` to `locales/<code>.json` (for example `de.json` or `pt-BR.json`) and translate the values. That's all: the app finds every file in that folder when it is built, and the new language shows up in the language list on first start and in Settings → Language.

- `"language"` is the language's name in itself, as it appears in the list (for example `"Deutsch"`). Files without it are skipped.
- `"dateLocale"` (optional) is the [BCP 47](https://en.wikipedia.org/wiki/IETF_language_tag) locale used to format dates (for example `"de-DE"`). It defaults to the file name.
- Keep the keys as they are and translate only the values. Keep `{{placeholders}}` such as `{{time}}` or `{{name}}` in the text: the app fills them in.
- A key you leave out falls back to English, so a partial translation still works.
- Language files are bundled at build time, so restart `npx expo start` after adding one.

## How scoring works

The score logic is in `lib/calc/flightScore.ts`, and its weights and thresholds are in `constants/scoring.ts`.

1. **Hard blockers** set the score to 0: rain or snow (by weather code, or rain probability ≥ 40%), wind at 80 m or gusts above the drone's limits, temperature outside the drone's range, and night hours when night flying is off.
2. Otherwise the hour gets a **weighted score** from wind at 80 m, gusts, wind at 120 m and at the surface, temperature, humidity, cloud cover and visibility.

To add a drone preset, add an entry to `constants/dronePresets.json` with the limits from the manufacturer's spec sheet.

## How the weather map loads data

Open-Meteo answers for single points, and its free tier allows 600 calls a minute, 5,000 an hour and 10,000 a day per IP address, so the map samples a grid rather than every pixel:

- **Grid** (`lib/map/grid.ts`): points on a 0.1° lattice from zoom 9 up, coarser when zoomed out (0.2°, 0.5°, 1°, then 2° below zoom 6). The loaded area is the visible area plus 30%, so short pans need no new requests, and one view loads at most 150 points.
- **Requests** (`lib/api/openMeteoGrid.ts`): one request covers up to 50 points. Each asks for exactly the 10 variables the score needs and 3 days, so every point costs one API call and covers every layer, both modes, all 24 hours and the next two days.
- **Loader** (`lib/map/gridLoader.ts`): caches points for an hour, in memory and on disk, and loads from the centre of the view outwards. It sends at most 300 points a minute and 3,000 an hour, and after an HTTP 429 it waits as long as the response's `Retry-After` header asks. Panning away drops the points of the old view that weren't sent yet.
- **Drone Score** mode runs the same `scoreDay()` as the forecast for each cell.
- **Drawing** (`lib/map/blend.ts`): colours blend from each cell centre to the next (`CELL_BLEND` = 0.5, a bilinear blend; smaller values keep a flat middle in each cell), so the weather doesn't change at a hard line. MapLibre fills are flat, so blend zones are cut into bands of nearly the same colour that follow the blend's curves, at most 1,500 polygons per view. The source has `tolerance={0}`: simplifying the bands would open hairline gaps between them.

## Pull requests

- Keep each pull request to one change, and describe what it changes and why.
- For anything visual, attach before and after screenshots.
- Check that the app still starts (`npx expo start`) and type-checks (`npx tsc --noEmit`).
