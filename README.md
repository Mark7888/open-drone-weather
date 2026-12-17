<div align="center">

<img src="docs/logo-tile.png" alt="OpenDroneWeather logo" width="160">

# OpenDroneWeather

**Know when it's safe to fly your drone, before you head out.**

OpenDroneWeather checks the next 16 days of weather against your drone's limits
and gives every hour a score, so good flying windows stand out right away.

[![Get it on Google Play](https://img.shields.io/badge/Get_it_on-Google_Play-01875F?style=for-the-badge&logo=googleplay&logoColor=white)](https://play.google.com/store/apps/details?id=com.mark7888.opendroneweather)
[![Download APK](https://img.shields.io/github/v/release/Mark7888/open-drone-weather?label=Download%20APK&logo=android&logoColor=white&color=3DDC84&style=for-the-badge)](https://github.com/Mark7888/open-drone-weather/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

<img src="docs/screenshots/demo.gif" alt="OpenDroneWeather: open the forecast, tap a day and scrub through the hours" width="100%">

</div>

## Why OpenDroneWeather?

Normal weather apps show the wind on the ground. Your drone flies a lot higher,
where it's often much windier. This app checks the weather up there against
your drone's limits.

- See the good days for the next 16 days at a glance
- Pick any hour to see why it's good or bad
- Weather map: wind, temperature, rain and the flight score around your location
- Profiles for common DJI drones, or add your own
- Free, open source, no ads, no account

## How the score works

Every hour gets a score from 0 to 100, colour-coded on the calendar:

| | Score | Meaning |
|---|---|---|
| 🔵 | 85–100 | **Excellent**: calm, clear conditions |
| 🟢 | 65–84 | **Good**: comfortable to fly |
| 🟡 | 40–64 | **Marginal**: flyable, but take care |
| 🔴 | 1–39 | **Poor**: close to your drone's limits |
| 🟥 | 0 | **Blocked**: rain, or wind or temperature beyond your drone's limits |

## Weather map

The Map tab shows the weather around your spot for the next two weeks:
temperature, wind at 10, 80 and 120 m, gusts, rain, clouds, humidity and
visibility, hour by hour. Switch to **Drone Score** to colour the map by how
good it is to fly your drone there, and find a calmer spot nearby.

<div align="center">

<img src="docs/screenshots/showcase-map.png" alt="Weather map: temperature, Drone Score and wind around Lone Pine, California" width="100%">

</div>

## Screenshots

<div align="center">

<img src="docs/screenshots/showcase-dark.png" alt="Dark mode: forecast calendar, a blocked hour, settings" width="100%">

<img src="docs/screenshots/showcase-light.png" alt="Light mode: forecast calendar, day detail, drone profiles" width="100%">

</div>

## Get the app

Download the latest APK from the
**[Releases page](https://github.com/Mark7888/open-drone-weather/releases/latest)**
and open it on your Android phone.

## Contributing

Bug reports, ideas and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) to get started.

If you find the app useful, you can
[buy me a coffee ☕](https://buymeacoffee.com/Mark7888).

## Credits

Weather data by [Open-Meteo](https://open-meteo.com) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
Place search by [Nominatim / OpenStreetMap](https://nominatim.org) contributors.
Map tiles by [OpenFreeMap](https://openfreemap.org), map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, rendered with [MapLibre](https://maplibre.org).
