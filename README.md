# Folio

A minimalist, self-hosted digital art gallery and screensaver designed for wall-mounted tablets, smart TVs, kiosks, and Home Assistant dashboards on Raspberry Pi.

Folio arranges your photographs into balanced, magazine-style mosaic spreads against a stark black (`#050505`) backdrop—dynamically matching portrait, square, landscape, and widescreen photos to each panel's aspect ratio so artwork transitions smoothly without awkward cropping.

---

## Features

- **Dynamic Magazine Layouts** — Curated 1-to-5 panel editorial spreads that evaluate viewport dimensions and match each photo by aspect ratio.
- **Smooth Motion & Transitions** — Choose between single-panel swaps, full magazine spread rotations, or a balanced mix, with Slide & Fade, Pure Crossfade, or Soft Drift animations plus optional Ken Burns motion.
- **Minimalist Overlays** — Optional corner overlays over measured protective scrims:
  - Geometric clock & date (12h / 24h)
  - Local weather via Open-Meteo (city search or lat/lon, °C / °F, no API key required)
  - Photo metadata & EXIF details (title, gallery, camera, focal length, aperture, shutter speed, ISO, date)
- **Display Care** — Scheduled nighttime dimming (supports overnight windows) and subtle OLED burn-in pixel shifting.
- **Flexible Media Sources** — Drag-and-drop individual images (`JPEG`, `PNG`, `WebP`, `GIF`, `AVIF`) or bulk `.zip` archives with automatic dimension and EXIF extraction, plus optional read-only Google Drive folder browsing and local import.
- **Galleries & Time Schedules** — Shuffle all photos, pin a single collection, or schedule galleries automatically by time of day and day of week.
- **Live Remote Management** — Lightweight mobile- and desktop-friendly web console (`/#/manage`) synced in real time across every connected display via Server-Sent Events (SSE).
- **Multi-Architecture Ready** — Pure-JavaScript image, EXIF, and ZIP tooling with zero native C++ build dependencies for fast builds on `amd64`, `arm64`, and `armv7` (Raspberry Pi).

---

## Quick Start

### Home Assistant App (Add-on Store)

This repository is structured as a Home Assistant Add-on repository (`repository.yaml` + `folio/config.yaml`) with built-in Ingress support and pre-built multi-architecture images (`amd64`, `aarch64`, `armv7`):

1. Push to `main` (or trigger the **Build & Publish Folio Container** workflow in GitHub Actions) to publish `ghcr.io/zepwn/folio:1.0.0`.
2. On GitHub, open **Packages → folio → Package settings** and make sure visibility is set to **Public** so Home Assistant can pull the image without credentials.
3. In Home Assistant, go to **Settings → Apps** (or **Add-ons**) → **Install app** (Add-on Store) → menu (`⋮`) → **Repositories**.
4. Add `https://github.com/ZePWN/Folio`, then install and start **Folio Gallery**.
5. Click **Open Web UI** (or enable **Show in sidebar**) for Ingress management, or point wall displays to `http://<home-assistant-ip>:3000/?kiosk=1`.

### Docker Compose

```bash
git clone https://github.com/ZePWN/Folio.git
cd Folio
docker compose up -d --build
```

- **Slideshow Display**: `http://<host>:3000/`
- **Remote Management Console**: `http://<host>:3000/#/manage`
- **Health Check**: `http://<host>:3000/api/health`

All uploaded photos, galleries, schedules, and settings are persisted in the mounted `./folio-data:/data` volume.

### Multi-Architecture Docker Build (x86_64 & Raspberry Pi)

```bash
docker buildx build \
  --platform linux/amd64,linux/arm64,linux/arm/v7 \
  -t ghcr.io/zepwn/folio:latest --push .
```

### Local Development

Requires Node.js 20+.

```bash
npm install
npm run dev
```

For a production build locally:

```bash
npm run build
NODE_ENV=production npm start
```

---

## Display Controls & Shortcuts

The slideshow launches edge-to-edge with no persistent chrome.

| Action | Input |
| --- | --- |
| Show / hide floating control bar | Tap or click canvas, or move mouse |
| Dismiss control bar | Tap canvas again or press `Esc` |
| Pause / resume slideshow | `Space` |
| Next magazine spread | `→` (Right Arrow) |
| Swap a single panel | `←` (Left Arrow) |
| Toggle fullscreen | `F` |
| Open management console | `M` or `S` |

For wall displays, Home Assistant dashboards, or casted screens, append `?kiosk=1` (e.g., `http://<host>:3000/?kiosk=1`) to hide the subtle corner settings icon. You can still tap the canvas, use keyboard shortcuts, or open `/#/manage` from another device to manage your gallery.

---

## Configuration & Storage

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory for `state.json` and `uploads/` |
| `NODE_ENV` | `development` | Set to `production` to serve the compiled `dist/` bundle |

### Data Layout

```text
/data
├── state.json        # Galleries, schedules, photo metadata, and display settings (atomic writes)
└── uploads/          # Uploaded, ZIP-extracted, and Drive-imported image files
```

### Optional Google Drive Import

Folio works completely standalone using local file and `.zip` uploads. To enable the optional **Drive & Host** browser for importing folders from Google Drive, configure a Firebase Web project with Google Sign-In enabled (`drive.readonly` scope) in `firebase-applet-config.json`. Access tokens are kept strictly in browser memory and imported images are saved locally to `/data/uploads` so displays continue running offline.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons
- **Backend**: Express, Server-Sent Events (SSE), Multer, `adm-zip`, `image-size`, `exifr`
- **Weather**: Open-Meteo Geocoding & Forecast APIs (server-cached, no API key required)
- **Containerization**: Multi-stage Node 22 Alpine Docker image (`amd64`, `arm64`, `armv7`)

---

## License

Apache-2.0
