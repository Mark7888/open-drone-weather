# Play Store listing images

`generate.js` makes every Google Play listing image except the icon, into `assets/playstore/`:

| Play Console field | Files | Size |
|---|---|---|
| Feature graphic | `feature-graphic.png` | 1024×500 |
| Phone screenshots | `phone/01-…06-*.png` | 1080×1920 |
| 7-inch tablet screenshots | `tablet-7/01-…06-*.png` | 1080×1920 |
| 10-inch tablet screenshots | `tablet-10/01-…06-*.png` | 1440×2560 |

Every screen is the real app: the script builds its web version, opens it in a
phone- or tablet-sized browser and takes screenshots. Only the data is made up
(`sample-data.js`: a 16-day forecast for Alabama Hills, California, a saved
place and a custom drone profile). The headlines, frames and backgrounds around
the screenshots are plain HTML/CSS in `generate.js`.

## Running it

The script uses [Playwright](https://playwright.dev) with Chromium. They aren't project dependencies, so install them once:

```bash
npm install --no-save playwright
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
the weather, edit `DAYS` in `sample-data.js`.
