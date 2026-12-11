<div align="center">

<img src="docs/logo.png" alt="OpenDroneWeather logo" width="160">

# OpenDroneWeather

**Know when it's safe to fly your drone, before you head out.**

OpenDroneWeather checks the next 16 days of weather against your drone's limits
and gives every hour a score, so good flying windows stand out right away.

[![Download APK](https://img.shields.io/github/v/release/Mark7888/open-drone-weather?label=Download%20APK&logo=android&logoColor=white&color=3DDC84&style=for-the-badge)](https://github.com/Mark7888/open-drone-weather/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

<img src="docs/screenshots/demo.gif" alt="OpenDroneWeather: open the forecast, tap a day and scrub through the hours" width="100%">

</div>

## Why OpenDroneWeather?

A normal weather app shows the wind on the ground. Your drone flies at 80 or
120 metres, where it's often a lot windier. OpenDroneWeather looks at the wind
up there, plus gusts, rain, temperature and daylight, and compares all of it
with what your drone can handle.

What you get:

- A calendar of the next 16 days, coloured hour by hour, so you can see the good days without reading numbers. It also picks the best day for you.
- Tap a day and drag your finger down it to go through the hours. Each hour shows its numbers, and if you shouldn't fly, the reason (say, rain or gusts over your drone's limit).
- Profiles for common DJI drones, or make your own with your drone's wind and temperature limits.
- Sunrise, sunset and golden hour on every day. Night hours count as no-fly unless you turn on night flying.
- Forecasts you've already loaded still work when you lose signal in the field.
- Free and open source. No ads, no account, and it only asks for your rough location.

## How the score works

Every hour gets a score from 0 to 100, colour-coded on the calendar:

| | Score | Meaning |
|---|---|---|
| 🔵 | 85–100 | **Excellent**: calm, clear conditions |
| 🟢 | 65–84 | **Good**: comfortable to fly |
| 🟡 | 40–64 | **Marginal**: flyable, but take care |
| 🔴 | 1–39 | **Poor**: close to your drone's limits |
| 🟥 | 0 | **Blocked**: rain, or wind or temperature beyond your drone's limits |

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
