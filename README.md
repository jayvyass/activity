# PULSE — Move. Track. Conquer.

A magnificent, Gen-Z styled fitness tracking PWA (Progressive Web App) that works
beautifully on **mobile and desktop**. Run, walk, or cycle with real GPS tracking,
live calorie burn calculations, and gorgeous shareable workout maps.

## Features

- **Real-time GPS tracking** for running, walking, and cycling
- **Smart calorie calculation** using MET (Metabolic Equivalent of Task) values that
  adjust with your pace and weight
- **Live stats**: distance, time, pace/speed, calories, top speed, elevation gain
- **Magnificent Gen-Z UI**: glassmorphism, animated mesh gradients, neon accents,
  Bricolage Grotesque display font, smooth view transitions
- **Downloadable workout map** (Strava-style 1080×1350 Instagram-ready PNG card)
  with the route polyline, gradient styling, and stats overlay
- **GPX export** — open your route in any GPS / fitness app
- **Activity history** with mini-thumbnail previews of every route
- **Profile/settings**: weight, height, units (metric/imperial)
- **Hold-to-finish** safety on the stop button (prevents accidental ends)
- **Demo mode** that simulates a believable route — perfect for testing indoors
  without GPS
- **PWA installable** on Android, iOS, Windows, Mac, Linux desktop
- **Offline-first** — service worker caches the app shell + map tiles you've used
- **No build step** — pure vanilla HTML / CSS / JS

## Quick start

This project is in your `htdocs` folder, so XAMPP can serve it directly:

1. Start Apache from XAMPP control panel.
2. Open `http://localhost/Activity/` in your browser.

For GPS to work, your browser **requires HTTPS** (or `localhost`). Both are fine
for development. If you deploy to production, you'll need an SSL certificate.

### Without XAMPP — run a quick local server

```bash
cd /opt/lampp/htdocs/Activity
python3 -m http.server 8000
```

Then open `http://localhost:8000/`.

## Install on your phone

1. Open the app in Chrome / Safari on your phone.
2. Tap the share / menu button.
3. Choose **"Add to Home Screen"** (iOS) or **"Install app"** (Android).
4. Open it from your home screen — runs full-screen like a native app.

## Install on desktop

In Chrome / Edge / Brave, you'll see an install icon in the address bar (or in
the three-dot menu under "Apps"). Click it to install as a standalone desktop app.

## How it works

| Module | Purpose |
| --- | --- |
| `index.html` | App shell with all views (home, start, tracker, summary, history, profile) |
| `css/style.css` | Design system — colors, typography, animations, responsive layouts |
| `js/utils.js` | Haversine distance, MET-based calorie calc, formatters |
| `js/storage.js` | LocalStorage wrapper for activities & profile |
| `js/tracker.js` | GPS state machine — uses `navigator.geolocation.watchPosition` |
| `js/map.js` | Leaflet map + live polyline rendering |
| `js/share.js` | Canvas-based downloadable summary card + GPX export |
| `js/app.js` | Router, view orchestration, event glue |
| `manifest.json` | PWA metadata |
| `sw.js` | Service worker (offline cache) |

### Data model

Each saved activity:

```js
{
  id: 'a...',
  activity: 'run' | 'walk' | 'cycle',
  startedAt: 1714220000000,
  endedAt: 1714223000000,
  duration: 1800,            // seconds
  distance: 5000,            // meters
  calories: 412,
  topSpeed: 4.2,             // m/s
  elevGain: 35,              // meters
  laps: [{ at, distance }],
  path: [{ lat, lng, t, alt, speed }, ...]
}
```

Stored in `localStorage` under `pulse:activities:v1` (per-device).

### Calorie formula

```
calories = MET(activity, speed) × weight(kg) × duration(hours)
```

MET tables come from the Compendium of Physical Activities and adjust based on
your speed (slow walk vs. brisk walk vs. power walk, etc.).

## Browser permissions

- **Location** — required for live GPS tracking. The browser will ask the first
  time you start a workout.
- For the **best accuracy** outdoors, allow precise location and keep the browser
  in the foreground.

If you can't give location access (or you're indoors), turn on **Demo Mode** on
the start screen — it simulates a believable route so you can try the app.

## Tech

- **Leaflet** for maps with **CartoDB Voyager** tiles (cleaned up with a CSS
  filter for a custom dark theme)
- **Geolocation API** for GPS
- **HTML Canvas** for the shareable workout card (rendered at 1080×1350,
  Instagram-portrait ready)
- No frameworks, no bundler — fast, lean, easy to hack on

## Customizing

- Tweak colors in `css/style.css` under `:root`
- Change MET tables in `js/utils.js` → `getMET()`
- Change card layout in `js/share.js` → `render()` and friends
- Map tiles can be swapped — see `js/map.js` `tileLayer(...)`. For darker tiles,
  try Stadia Maps Alidade Smooth Dark (requires API key).

## License

MIT — go wild.
