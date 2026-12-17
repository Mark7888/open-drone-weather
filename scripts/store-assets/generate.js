#!/usr/bin/env node
// Generates the Google Play listing images into assets/playstore/:
//   feature-graphic.png        1024×500
//   phone/NN-*.png             1080×1920 (9:16)
//   tablet-7/NN-*.png          1080×1920 (9:16)
//   tablet-10/NN-*.png         1440×2560 (9:16)
// and the README's showcases, docs/screenshots/showcase-{dark,light,map}.png,
// and its demo GIF, docs/screenshots/demo.gif (needs ffmpeg).
//
// Every screen is the real app (its web build) with sample data from
// sample-data.js; the layout around it is plain HTML/CSS. See README.md.
//
//   node scripts/store-assets/generate.js [--skip-export]

const { execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const data = require('./sample-data');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'assets/playstore');
const WEB = path.join(os.tmpdir(), 'odw-store-web');
const RAW = path.join(os.tmpdir(), 'odw-store-raw');
const PORT = 8123;

// Screenshot order and captions. `screen` names a capture below.
const SHOTS = [
  { screen: 'forecast', theme: 'light', title: 'Know when it\'s<br><em>safe to fly</em>' },
  { screen: 'day', theme: 'light', title: 'See why,<br><em>hour by hour</em>' },
  { screen: 'blocked', theme: 'light', title: 'Clear <em>no-fly</em><br>reasons' },
  { screen: 'map-wind', theme: 'light', title: 'Wind and weather<br><em>on the map</em>' },
  { screen: 'map-score', theme: 'dark', title: 'Find the <em>best spot</em><br>to fly' },
  { screen: 'drones', theme: 'dark', title: 'Made for<br><em>your drone</em>' },
  { screen: 'edit', theme: 'dark', title: 'Your drone\'s limits,<br><em>your rules</em>', inset: true },
  { screen: 'settings', theme: 'dark', title: 'Light or dark,<br><em>your units</em>' },
];

// Weather map layers to capture: chip label, capture name.
const MAP_LAYERS = [['Temperature', 'map-temperature'], ['Wind 80 m', 'map-wind']];

// Device classes: CSS viewport of the captured app, the final canvas, and the frame.
const DEVICES = {
  phone: { viewport: [412, 892], scale: 2, canvas: [1080, 1920], screenW: 660, bezel: 16, radius: 52, type: 'phone' },
  'tablet-7': { viewport: [600, 960], scale: 1.75, canvas: [1080, 1920], screenW: 860, bezel: 26, radius: 30, type: 'tablet' },
  'tablet-10': { viewport: [800, 1280], scale: 1.75, canvas: [1440, 2560], screenW: 1160, bezel: 34, radius: 38, type: 'tablet' },
};

function exportWeb() {
  console.log('Building the web version of the app…');
  fs.rmSync(WEB, { recursive: true, force: true });
  // EXPO_PUBLIC_WEB_MAP_SHIM: draw the Map tab with MapLibre GL JS (maplibre-web.tsx, metro.config.js)
  execSync(`npx expo export --platform web --output-dir "${WEB}"`, {
    cwd: ROOT, stdio: 'inherit', env: { ...process.env, CI: '1', EXPO_PUBLIC_WEB_MAP_SHIM: '1' },
  });
}

// Static server with SPA fallback. On web, expo-secure-store has no backend, so
// the bundle is patched as it is served to read and write window.__odwStore
// instead; the page seeds that with the app state from sample-data.js.
function serve() {
  const types = { '.mjs': 'application/javascript', '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.json': 'application/json' };
  // Only the files of the build are served, from a list made here: a request
  // picks an entry by its URL path and never becomes part of a file path.
  const files = new Map();
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else files.set('/' + path.relative(WEB, file).split(path.sep).join('/'), file);
    }
  })(WEB);
  // MapLibre GL JS for the map stand-in, loaded by the page as window.maplibregl
  const MAPLIBRE = path.join(path.dirname(require.resolve('maplibre-gl/package.json')), 'dist');
  for (const name of fs.readdirSync(MAPLIBRE)) files.set(`/__maplibre/${name}`, path.join(MAPLIBRE, name));
  const index = files.get('/index.html');
  const mapScripts = '<link rel="stylesheet" href="/__maplibre/maplibre-gl.css">'
    + '<script type="module">import * as m from "/__maplibre/maplibre-gl.mjs"; window.maplibregl = m;</script>';
  return http.createServer((req, res) => {
    let urlPath;
    try { urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { urlPath = '/'; }
    const file = files.get(urlPath) || index; // anything else is an app route: serve the app
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    if (file === index) {
      res.end(fs.readFileSync(file, 'utf8').replace('</head>', `${mapScripts}</head>`));
    } else if (file.endsWith('.js')) {
      res.end(fs.readFileSync(file, 'utf8').replace(/\b\w+\.default\.(get|set|delete)ValueWithKeyAsync\b/g, 'window.__odwStore.$1ValueWithKeyAsync'));
    } else {
      fs.createReadStream(file).pipe(res);
    }
  }).listen(PORT, '127.0.0.1');
}

async function capture(browser, deviceName, theme) {
  const dev = DEVICES[deviceName];
  const [vw, vh] = dev.viewport;
  const ctx = await browser.newContext({
    viewport: { width: vw, height: vh }, deviceScaleFactor: dev.scale, isMobile: true, hasTouch: true,
    colorScheme: theme, timezoneId: data.TIMEZONE, locale: 'en-US',
  });
  await ctx.addInitScript((state) => {
    const mem = { ...state };
    window.__odwStore = {
      getValueWithKeyAsync: async (k) => (k in mem ? mem[k] : null),
      setValueWithKeyAsync: async (v, k) => { mem[k] = v; },
      deleteValueWithKeyAsync: async (k) => { delete mem[k]; },
    };
  }, data.appState(theme));
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(data.NOW));
  // The forecast asks for wind direction; the map grid's requests don't
  await page.route('**/api.open-meteo.com/**', (r) => r.fulfill({
    json: r.request().url().includes('wind_direction_80m') ? data.openMeteoResponse() : data.gridResponse(r.request().url()),
  }));
  await page.route('**/nominatim.openstreetmap.org/**', (r) => r.fulfill({ json: [] }));
  page.on('pageerror', (e) => console.warn(`  page error (${deviceName}/${theme}):`, e.message));

  const url = (p) => `http://localhost:${PORT}${p}`;
  const snap = async (name) => page.screenshot({ path: path.join(RAW, `${deviceName}-${theme}-${name}.png`) });
  const home = async () => { await page.goto(url('/')); await page.getByText('Best day to fly').waitFor(); await page.waitForTimeout(600); };
  const openDay = async (day) => { await page.getByText(day, { exact: true }).first().click(); await page.getByText('/ 100').waitFor(); await page.waitForTimeout(600); };
  // Drags the hour pointer (which opens at 12:00) to the given hour.
  const dragTo = async (hour) => {
    const label = await page.getByText('12:00', { exact: true }).boundingBox();
    const x = vw / 2, y0 = label.y + label.height / 2, y1 = y0 + (hour - 12) * (vh * 0.45) / 24;
    await page.mouse.move(x, y0); await page.mouse.down();
    for (let i = 1; i <= 20; i++) { await page.mouse.move(x, y0 + (y1 - y0) * i / 20); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(500);
  };

  await home(); await snap('forecast');
  await openDay('12'); await dragTo(10.5); await snap('day');
  await home(); await openDay('13'); await dragTo(17.5); await snap('blocked');
  if (deviceName === 'phone' && theme === 'dark') await recordDemo(page, home, vw, vh);
  await page.goto(url('/drones')); await page.getByText('Drone Profiles').waitFor(); await page.waitForTimeout(500); await snap('drones');
  // The custom profile's row holds two nested buttons: edit (pencil), then delete.
  await page.locator('div[tabindex]').filter({ hasText: 'My Mini 4 Pro' }).last().locator('div[tabindex]').first().click();
  await page.getByText('Edit Drone').waitFor(); await page.waitForTimeout(600); await snap('edit');
  await page.goto(url('/settings')); await page.getByText('DISPLAY').waitFor(); await page.waitForTimeout(500); await snap('settings');

  // Map: wait for the grid to load and the map to finish drawing
  const settled = () => page.waitForFunction(() => {
    const map = window.__odwMap;
    return map && map.loaded() && map.areTilesLoaded() && !map.isMoving() && !document.body.innerText.includes('Loading weather');
  }, null, { timeout: 60000, polling: 250 });
  const mapSettled = async () => { await settled(); await page.waitForTimeout(1000); await settled(); };
  await page.goto(url('/map')); await page.getByText('Drone Score').waitFor();
  for (const [chip, name] of MAP_LAYERS) {
    await page.getByText(chip, { exact: true }).click(); await mapSettled(); await snap(name);
  }
  // Drone Score on a calm morning: drag the hour slider (other days open at 12:00) to 07:00
  await page.getByText('Drone Score', { exact: true }).click();
  await page.getByText('Tue 12', { exact: true }).click();
  const track = await page.getByLabel('Hour').boundingBox();
  const atHour = (h) => track.x + track.width * (h + 0.5) / 24;
  const ty = track.y + track.height / 2;
  await page.mouse.move(atHour(12), ty); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(atHour(12 - 5 * i / 10), ty); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.getByText('07:00', { exact: true }).waitFor(); await mapSettled(); await snap('map-score');
  await ctx.close();
}

// The README's demo GIF: open the forecast, tap a day, scrub through its hours
// to a blocked one. Each frame is a screenshot plus where the finger is
// (CSS px of the page, or null) and how long the frame shows (ms).
const DEMO = path.join(RAW, 'demo');
async function recordDemo(page, home, vw, vh) {
  fs.mkdirSync(DEMO, { recursive: true });
  const frames = [];
  const shot = async (ms, touch = null) => {
    const file = path.join(DEMO, `raw-${String(frames.length).padStart(2, '0')}.png`);
    await page.screenshot({ path: file });
    frames.push({ file, ms, touch });
  };
  await home(); await shot(2200);
  const day = await page.getByText('13', { exact: true }).first().boundingBox();
  const tap = { x: day.x + day.width / 2, y: day.y + day.height / 2 };
  await shot(240, tap);
  await page.mouse.click(tap.x, tap.y); await page.getByText('/ 100').waitFor(); await page.waitForTimeout(600);
  await shot(120, tap);
  await shot(920);
  // Drag the hour pointer (which opens at 12:00) up to the morning, then down to a rainy evening
  const label = await page.getByText('12:00', { exact: true }).boundingBox();
  const x = vw / 2, y0 = label.y + label.height / 2;
  const yAt = (hour) => y0 + (hour - 12) * (vh * 0.45) / 24;
  await page.mouse.move(x, y0); await page.mouse.down();
  const glide = async (from, to, steps) => {
    for (let i = 1; i <= steps; i++) {
      const y = yAt(from + (to - from) * i / steps);
      await page.mouse.move(x, y); await page.waitForTimeout(40);
      await shot(i % 4 === 0 ? 120 : 80, { x, y });
    }
  };
  await glide(12, 6.4, 12);
  frames[frames.length - 1].ms = 720;
  await glide(6.4, 17.3, 21);
  await page.mouse.up(); await page.waitForTimeout(500);
  await shot(2400);
  fs.writeFileSync(path.join(DEMO, 'frames.json'), JSON.stringify(frames));
}

const img = (file) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;

function statusBar(dark, type) {
  return `<div class="status ${type}" style="color:${dark ? '#fff' : '#111'}"><span>10:40</span><span class="icons"><i></i><i></i><b></b></span></div>`;
}

const BACKGROUNDS = {
  light: { bg: 'radial-gradient(120% 70% at 50% 0%, #ffffff 0%, #e3f2fd 45%, #a9d3f8 100%)', text: '#0d2338', accent: '#1e88e5', frame: '#1b1e24' },
  dark: { bg: 'radial-gradient(120% 70% at 50% 0%, #1f5a8a 0%, #0d2338 50%, #070d16 100%)', text: '#ffffff', accent: '#00e5ff', frame: '#05070b' },
};

function screenshotPage(dev, shot, rawFile) {
  const [cw, ch] = dev.canvas;
  const [vw, vh] = dev.viewport;
  const k = dev.screenW / vw; // CSS px of the app → px on the canvas
  const sh = Math.round(vh * k);
  const c = BACKGROUNDS[shot.theme];
  const titleSize = Math.round(cw * 0.074);
  return `<!DOCTYPE html><html><head><style>
    * { box-sizing: border-box; }
    body { margin: 0; width: ${cw}px; height: ${ch}px; overflow: hidden; background: ${c.bg}; font-family: 'Inter Display', Inter, sans-serif; }
    .wrap { height: 100%; display: flex; flex-direction: column; align-items: center; }
    h1 { margin: ${Math.round(ch * 0.065)}px ${Math.round(cw * 0.08)}px 0; color: ${c.text}; font-size: ${titleSize}px; line-height: 1.12; font-weight: 800; letter-spacing: -0.02em; text-align: center; }
    h1 em { font-style: normal; color: ${c.accent}; }
    .device { margin-top: auto; margin-bottom: auto; padding: ${dev.bezel}px; border-radius: ${dev.radius + dev.bezel}px; background: ${c.frame};
      box-shadow: 0 ${Math.round(cw * 0.03)}px ${Math.round(cw * 0.08)}px rgba(0,0,0,${shot.theme === 'dark' ? 0.55 : 0.28}), inset 0 0 0 2px rgba(255,255,255,0.08); }
    .screen { position: relative; width: ${dev.screenW}px; height: ${sh}px; border-radius: ${dev.radius}px; overflow: hidden; }
    .screen img { width: 100%; height: 100%; display: block; }
    .screen.inset img { position: absolute; top: ${Math.round(44 * k)}px; height: ${sh}px; }
    .status { position: absolute; top: 0; left: 0; right: 0; height: ${Math.round(44 * k)}px; display: flex; justify-content: space-between; align-items: center;
      padding: ${Math.round(6 * k)}px ${Math.round(30 * k)}px 0; font: 600 ${Math.round(15 * k)}px Inter, sans-serif; }
    .status.phone::after { content: ''; position: absolute; left: 50%; top: ${Math.round(13 * k)}px; width: ${Math.round(20 * k)}px; height: ${Math.round(20 * k)}px; margin-left: -${Math.round(10 * k)}px; border-radius: 50%; background: #000; }
    .icons { display: flex; gap: ${Math.round(5 * k)}px; align-items: center; }
    .icons i { width: ${Math.round(14 * k)}px; height: ${Math.round(10 * k)}px; border-radius: 2px; background: currentColor; opacity: 0.9; }
    .icons b { width: ${Math.round(22 * k)}px; height: ${Math.round(11 * k)}px; border-radius: 3px; border: 2px solid currentColor; background: linear-gradient(90deg, currentColor 70%, transparent 70%); }
  </style></head><body><div class="wrap">
    <h1>${shot.title}</h1>
    <div class="device"><div class="screen${shot.inset ? ' inset' : ''}"><img src="${img(rawFile)}">${statusBar(shot.theme === 'dark', dev.type)}</div></div>
  </div></body></html>`;
}

function featureGraphicPage() {
  const logo = img(path.join(ROOT, 'docs/logo.png'));
  const phone = (file, extra) => `<div class="handset" style="${extra}"><div class="screen"><img src="${img(file)}">${statusBar(file.includes('-dark-'), 'phone')}</div></div>`;
  return `<!DOCTYPE html><html><head><style>
    * { box-sizing: border-box; }
    body { margin: 0; width: 1024px; height: 500px; overflow: hidden; position: relative;
      background: radial-gradient(90% 120% at 75% 10%, #1f5a8a 0%, #0d2338 55%, #070d16 100%); font-family: 'Inter Display', Inter, sans-serif; }
    .text { position: absolute; left: 64px; top: 0; bottom: 0; width: 470px; display: flex; flex-direction: column; justify-content: center; }
    .logo { width: 112px; height: 112px; margin-bottom: 22px; border-radius: 26px; background: #fff; display: flex; align-items: center; justify-content: center; box-shadow: 0 12px 30px rgba(0,0,0,0.35); }
    .logo img { width: 92px; }
    h1 { margin: 0; color: #fff; font-size: 54px; font-weight: 800; letter-spacing: -0.02em; }
    p { margin: 12px 0 0; color: #b9d7f0; font: 500 25px/1.3 Inter, sans-serif; }
    p em { font-style: normal; color: #00e5ff; }
    .handset { position: absolute; padding: 9px; border-radius: 38px; background: #05070b; box-shadow: 0 30px 60px rgba(0,0,0,0.55), inset 0 0 0 2px rgba(255,255,255,0.08); }
    .screen { position: relative; width: 247px; height: 535px; border-radius: 30px; overflow: hidden; }
    .screen img { width: 100%; height: 100%; display: block; }
    .status { position: absolute; top: 0; left: 0; right: 0; height: 26px; display: flex; justify-content: space-between; align-items: center; padding: 4px 18px 0; font: 600 9px Inter, sans-serif; }
    .status.phone::after { content: ''; position: absolute; left: 50%; top: 8px; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; background: #000; }
    .icons { display: flex; gap: 3px; align-items: center; } .icons i { width: 8px; height: 6px; border-radius: 1px; background: currentColor; }
    .icons b { width: 13px; height: 7px; border-radius: 2px; border: 1.5px solid currentColor; background: linear-gradient(90deg, currentColor 70%, transparent 70%); }
  </style></head><body>
    <div class="text"><div class="logo"><img src="${logo}"></div><h1>OpenDroneWeather</h1><p>Know when it's <em>safe to fly</em>,<br>hour by hour.</p></div>
    ${phone(path.join(RAW, 'phone-light-map-score.png'), 'left: 790px; top: 92px; transform: rotate(8deg);')}
    ${phone(path.join(RAW, 'phone-dark-forecast.png'), 'left: 560px; top: 46px; transform: rotate(-4deg);')}
  </body></html>`;
}

// README images: three phones, the middle one raised.
const SHOWCASES = {
  'showcase-dark.png': { theme: 'dark', files: ['phone-dark-forecast.png', 'phone-dark-blocked.png', 'phone-dark-settings.png'] },
  'showcase-light.png': { theme: 'light', files: ['phone-light-forecast.png', 'phone-light-day.png', 'phone-light-drones.png'] },
  'showcase-map.png': { theme: 'dark', files: ['phone-light-map-temperature.png', 'phone-dark-map-score.png', 'phone-light-map-wind.png'] },
};

function showcasePage({ theme, files: [left, middle, right] }) {
  const phone = (file, top) => `<div class="handset" style="margin-top:${top}px"><div class="screen"><img src="${img(path.join(RAW, file))}">${statusBar(file.includes('-dark-'), 'phone')}</div></div>`;
  return `<!DOCTYPE html><html><head><style>
    * { box-sizing: border-box; }
    body { margin: 0; width: 1800px; height: 1180px; overflow: hidden; display: flex; justify-content: center; align-items: flex-start; gap: 84px;
      background: ${BACKGROUNDS[theme].bg}; font-family: 'Inter Display', Inter, sans-serif; }
    .handset { padding: 14px; border-radius: 60px; background: ${BACKGROUNDS[theme].frame}; box-shadow: 0 30px 70px rgba(0,0,0,${theme === 'dark' ? 0.55 : 0.28}), inset 0 0 0 2px rgba(255,255,255,0.08); }
    .screen { position: relative; width: 412px; height: 892px; border-radius: 46px; overflow: hidden; }
    .screen img { width: 100%; height: 100%; display: block; }
    .status { position: absolute; top: 0; left: 0; right: 0; height: 44px; display: flex; justify-content: space-between; align-items: center; padding: 6px 30px 0; font: 600 15px Inter, sans-serif; }
    .status.phone::after { content: ''; position: absolute; left: 50%; top: 13px; width: 20px; height: 20px; margin-left: -10px; border-radius: 50%; background: #000; }
    .icons { display: flex; gap: 5px; align-items: center; } .icons i { width: 14px; height: 10px; border-radius: 2px; background: currentColor; opacity: 0.9; }
    .icons b { width: 22px; height: 11px; border-radius: 3px; border: 2px solid currentColor; background: linear-gradient(90deg, currentColor 70%, transparent 70%); }
  </style></head><body>
    ${phone(left, 130)}
    ${phone(middle, 84)}
    ${phone(right, 130)}
  </body></html>`;
}

// One GIF frame: drones and settings on the sides, the demo in the middle.
function demoFramePage(frame) {
  const side = 300 / 412, mid = 320 / 412; // screen width / CSS px of the capture
  const handset = (file, k, left, top, touch) => `<div class="handset" style="left:${left}px;top:${top}px"><div class="screen" style="width:${412 * k}px;height:${892 * k}px">`
    + `<img src="${img(file)}">${statusBar(true, 'phone')}`
    + (touch ? `<div class="touch" style="left:${touch.x * k}px;top:${touch.y * k}px"></div>` : '') + '</div></div>';
  return `<!DOCTYPE html><html><head><style>
    * { box-sizing: border-box; }
    body { margin: 0; width: 1100px; height: 792px; overflow: hidden; position: relative; background: ${BACKGROUNDS.dark.bg}; font-family: 'Inter Display', Inter, sans-serif; }
    .handset { position: absolute; padding: 10px; border-radius: 44px; background: ${BACKGROUNDS.dark.frame}; box-shadow: 0 24px 50px rgba(0,0,0,0.55), inset 0 0 0 2px rgba(255,255,255,0.08); }
    .screen { position: relative; border-radius: 34px; overflow: hidden; }
    .screen img { width: 100%; height: 100%; display: block; }
    .touch { position: absolute; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; background: rgba(255,255,255,0.55); border: 2px solid rgba(255,255,255,0.85); box-shadow: 0 2px 8px rgba(0,0,0,0.35); }
    .status { position: absolute; top: 0; left: 0; right: 0; height: 32px; display: flex; justify-content: space-between; align-items: center; padding: 4px 22px 0; font: 600 11px Inter, sans-serif; }
    .status.phone::after { content: ''; position: absolute; left: 50%; top: 9px; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%; background: #000; }
    .icons { display: flex; gap: 4px; align-items: center; } .icons i { width: 10px; height: 7px; border-radius: 1px; background: currentColor; opacity: 0.9; }
    .icons b { width: 16px; height: 8px; border-radius: 2px; border: 1.5px solid currentColor; background: linear-gradient(90deg, currentColor 70%, transparent 70%); }
  </style></head><body>
    ${handset(path.join(RAW, 'phone-dark-drones.png'), side, 35, 60)}
    ${handset(path.join(RAW, 'phone-dark-settings.png'), side, 745, 60)}
    ${handset(frame.file, mid, 380, 25, frame.touch)}
  </body></html>`;
}

// Renders the demo frames and joins them into a GIF with ffmpeg (palette made from all frames).
async function renderDemo(browser, file) {
  try { execSync('ffmpeg -version', { stdio: 'ignore' }); } catch {
    console.warn('ffmpeg not found: skipping the demo GIF'); return;
  }
  const frames = JSON.parse(fs.readFileSync(path.join(DEMO, 'frames.json'), 'utf8'));
  const list = [];
  for (const [i, frame] of frames.entries()) {
    const out = path.join(DEMO, `frame-${String(i).padStart(2, '0')}.png`);
    await render(browser, demoFramePage(frame), [1100, 792], out);
    list.push(`file '${out}'`, `duration ${frame.ms / 1000}`);
  }
  list.push(list[list.length - 2]); // the concat demuxer drops the last duration otherwise
  fs.writeFileSync(path.join(DEMO, 'frames.txt'), list.join('\n'));
  execSync(`ffmpeg -y -loglevel error -f concat -safe 0 -i "${path.join(DEMO, 'frames.txt')}" -fps_mode vfr `
    + `-vf "split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" -loop 0 "${file}"`);
}

async function render(browser, html, [w, h], file) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    // A modal screen has no status-bar space of its own: it is shifted down,
    // and the space above it takes the colour of the modal's header.
    for (const screen of document.querySelectorAll('.screen.inset')) {
      const im = screen.querySelector('img');
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext('2d'); g.drawImage(im, 0, 0);
      const [r, gr, b] = g.getImageData(4, 4, 1, 1).data;
      screen.style.background = `rgb(${r},${gr},${b})`;
    }
  });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, omitBackground: false });
  await page.close();
}

(async () => {
  if (!process.argv.includes('--skip-export') || !fs.existsSync(WEB)) exportWeb();
  fs.rmSync(RAW, { recursive: true, force: true }); fs.mkdirSync(RAW, { recursive: true });
  const server = serve();
  const browser = await chromium.launch();
  try {
    for (const dev of Object.keys(DEVICES)) {
      for (const theme of ['light', 'dark']) {
        console.log(`Capturing ${dev} (${theme})…`);
        await capture(browser, dev, theme);
      }
    }
    fs.rmSync(OUT, { recursive: true, force: true });
    for (const [name, dev] of Object.entries(DEVICES)) {
      for (const [i, shot] of SHOTS.entries()) {
        const file = path.join(OUT, name, `${String(i + 1).padStart(2, '0')}-${shot.screen}.png`);
        await render(browser, screenshotPage(dev, shot, path.join(RAW, `${name}-${shot.theme}-${shot.screen}.png`)), dev.canvas, file);
      }
    }
    await render(browser, featureGraphicPage(), [1024, 500], path.join(OUT, 'feature-graphic.png'));
    await renderDemo(browser, path.join(ROOT, 'docs/screenshots/demo.gif'));
    for (const [name, spec] of Object.entries(SHOWCASES)) {
      await render(browser, showcasePage(spec), [1800, 1180], path.join(ROOT, 'docs/screenshots', name));
    }
    console.log(`Done: ${path.relative(ROOT, OUT)}/`);
  } finally {
    await browser.close();
    server.close();
  }
})();
