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

General weather apps tell you whether to take an umbrella. A drone pilot needs
to know whether the wind **at 120 m** will make the drone drift, whether a gust
will go over what the drone can handle, and when the light is good. That's what
this app shows.

- 🗓️ **The next three weeks at a glance.** A calendar where each day is coloured hour by hour. Good days stand out, and the app names the best day to fly.
- 🌬️ **Wind where your drone flies.** Wind at the surface, 80 m and 120 m, plus gusts, not just the ground-level number.
- 🚁 **Scored for your drone.** Built-in profiles for popular DJI drones, or set the wind, temperature and humidity limits of your own.
- 🔍 **It shows why.** Tap a day and drag through the hours to see every factor. When an hour is blocked (rain, too much wind, too cold or hot), it says exactly why.
- 🌅 **Sunrise, sunset and golden hour** shown on each day, with night hours left out unless you turn on night flying.
- 📴 **Works offline.** Forecasts you've already loaded stay available with no signal, which helps out in the field.
- 🔓 **Free and open source.** No ads, no account, no API key. It only asks for your approximate location.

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
