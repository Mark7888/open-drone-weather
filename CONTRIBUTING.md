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

Run the unit tests (the scoring and time-zone logic in `lib/`) with:

```bash
npm test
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
app/            Screens (Expo Router): forecast, day detail, drones, settings, location search
lib/api/        Open-Meteo and Nominatim clients
lib/calc/       Flight score and sun-time calculations
lib/cache/      Offline forecast cache
store/          Zustand stores (settings, drones, locations, weather)
constants/      Scoring weights and thresholds, built-in drone presets
theme/          Light and dark colours
```

## How scoring works

The score logic is in `lib/calc/flightScore.ts`, and its weights and thresholds are in `constants/scoring.ts`.

1. **Hard blockers** set the score to 0: rain or snow (by weather code, or rain probability ≥ 40%), wind at 80 m or gusts above the drone's limits, temperature outside the drone's range, and night hours when night flying is off.
2. Otherwise the hour gets a **weighted score** from wind at 80 m, gusts, wind at 120 m and at the surface, temperature, humidity, cloud cover and visibility.

To add a drone preset, add an entry to `constants/dronePresets.json` with the limits from the manufacturer's spec sheet.

## Pull requests

- Keep each pull request to one change, and describe what it changes and why.
- For anything visual, attach before and after screenshots.
- Check that the app still starts (`npx expo start`) and type-checks (`npx tsc --noEmit`).
