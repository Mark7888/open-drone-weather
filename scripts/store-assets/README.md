# Play Store listing images

`generate.js` makes every Google Play listing image except the icon, into `assets/playstore/`:

| Play Console field | Files | Size |
|---|---|---|
| Feature graphic | `feature-graphic.png` | 1024×500 |
| Phone screenshots | `phone/01-…08-*.png` | 1080×1920 |
| 7-inch tablet screenshots | `tablet-7/01-…08-*.png` | 1080×1920 |
| 10-inch tablet screenshots | `tablet-10/01-…08-*.png` | 1440×2560 |

It also makes the README's three-phone showcases, `docs/screenshots/showcase-dark.png`, `showcase-light.png` and `showcase-map.png` (`SHOWCASES` in `generate.js`), and its demo GIF, `docs/screenshots/demo.gif` (`recordDemo`). The GIF needs [ffmpeg](https://ffmpeg.org); without it the script skips the GIF.

Every screen is the real app: the script builds its web version, opens it in a
phone- or tablet-sized browser and takes screenshots. Only the data is made up
(`sample-data.js`: a 16-day forecast for Alabama Hills, California, a saved
place and a custom drone profile). The headlines, frames and backgrounds around
the screenshots are plain HTML/CSS in `generate.js`.

The Map tab's native MapLibre library has no web version, so the script builds
the app with `EXPO_PUBLIC_WEB_MAP_SHIM=1`. With that set, `metro.config.js`
swaps in `maplibre-web.tsx`, which draws the same map with
[MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/). The base map comes
from OpenFreeMap as usual, and the weather grid's requests get made-up data
from `sample-data.js` (`gridResponse`). Normal builds never include the stand-in.

## Running it

The script uses [Playwright](https://playwright.dev) with Chromium, and MapLibre GL JS for the map. They aren't project dependencies, so install them once:

```bash
npm install --no-save playwright maplibre-gl
```

```bash
npx playwright install chromium
```

Then, from the repository root:

```bash
node scripts/store-assets/generate.js
```

Add `--skip-export` to reuse the last web build when only the layout or captions changed.

To change the headlines or the order, edit `SHOTS` in `generate.js`. To change
the weather, edit `DAYS` in `sample-data.js`; the map's weather away from the
forecast location comes from `siteAt` there.
