# Folio

A minimalist, self-hosted digital art gallery and screensaver designed for wall-mounted tablets, smart TVs, Google Nest Hubs, kiosks, and Home Assistant dashboards.

Folio arranges your photographs and short video clips into balanced, magazine-style mosaic spreads against a stark black (`#050505`) backdrop—dynamically matching portrait, square, landscape, and widescreen media to each panel's aspect ratio so artwork transitions smoothly without awkward cropping.

---

## Features

- **Dynamic Magazine Layouts** — Curated 1-to-5 panel editorial spreads that evaluate viewport dimensions and match each photo by orientation (`Relaxed`, `Balanced`, or `Strict` aspect-ratio matching).
- **Smooth Motion & Short Video Playback** — Single-panel swaps, full magazine spread rotations, or a balanced mix with Slide & Fade, Pure Crossfade, or Soft Drift transitions, single-frame Ken Burns motion, and short video playback (`MP4`, `WebM`, `MOV`, `M4V` — auto-trimmed to 30 seconds, at most one video visible at a time, muted by default).
- **Minimalist Overlays** — Optional overlays over measured protective scrims:
  - Geometric clock & date (12h / 24h) in any corner
  - Local weather via Open-Meteo (city search or lat/lon, °C / °F, no API key required)
  - Per-image Photo Metadata & EXIF captions with 6 image positions, 4 typography styles (including *Hairline Thin*), and horizontal (`·`) or stacked layouts
- **Direct Cast & Dashboard Switcher** — Built-in native Google Cast v2 controller (no CATT or Home Assistant Cast required) right inside **Overlays → Kiosk & Nest**:
  - Automatic local-network discovery (`mDNS`) for Nest Hubs and Chromecasts plus manual IP fallback across multiple saved displays
  - Built-in Google Cast Receiver keep-alive (`disableIdleTimeout: true`) so Nest Hubs display Folio indefinitely without dropping after 10 minutes or flickering
  - Per-device **Cast Folio**, **Cast Dashboard**, and **Stop** controls with a configurable auto-return screensaver timer that switches dashboards back to Folio automatically
  - Ready-to-copy Home Assistant `rest_command` webhooks (`/api/cast/folio`, `/api/cast/dashboard`, `/api/cast/stop`, and per-device endpoints)
- **Nest Hub & Kiosk Mode** — Dedicated **Overlays → Kiosk & Nest** settings built for low-memory Cast receivers like Google Nest Hub 2:
  - Server-side media crushing (`Ultra-Light`, `Balanced`, `Crisp`) with optional video audio stripping (`-an`) or poster-frame-only mode
  - Automatic Nest Hub / Chromecast (`CrKey`) detection and ready-to-paste Home Assistant Webpage Card YAML
  - Complete Management UI removal when `?kiosk=1` is applied (code-split so kiosk screens never load manager code into memory)
  - Controls to hide the floating control bar, disable swipe gestures, remove GPU backdrop blur, pause/unload video decoders when hidden, use simplified fade-through-black low-RAM transitions, and schedule quiet periodic self-refreshes
  - Background Nest cache pre-warming (manual or automatic on upload) with an automatic LRU disk usage limit
- **Display Care** — Scheduled nighttime dimming (supports overnight windows) and subtle OLED burn-in pixel shifting.
- **Resilient Uploads & Automatic HEIC Conversion** — Drag-and-drop photos (`JPEG`, `PNG`, `WebP`, `GIF`, `AVIF`, `HEIC`/`HEIF`), short videos, or bulk `.zip` archives with a live sequential upload queue that skips unsupported or corrupted files without aborting the batch. `HEIC`/`HEIF` images are automatically converted to high-quality JPEG (preserving EXIF) across local uploads, ZIP archives, and Google Drive imports.
- **Galleries & Time Schedules** — Shuffle all media, pin a single collection, or schedule galleries automatically by time of day and day of week.
- **Live Remote Management** — Mobile- and desktop-friendly web console (`/#/manage`) synced in real time across every connected display via Server-Sent Events (SSE).
- **Multi-Architecture Ready** — Multi-stage Alpine Docker image built for `amd64`, `arm64`, and `armv7` (Raspberry Pi).

---

## Quick Start

### Home Assistant App (Add-on Store)

This repository is structured as a Home Assistant Add-on repository (`repository.yaml` + `folio/config.yaml`) with built-in Ingress support and pre-built multi-architecture images (`amd64`, `aarch64`, `armv7`):

1. Push to `main` (or trigger the **Build & Publish Folio Container** workflow in GitHub Actions) to publish `ghcr.io/zepwn/folio`.
2. On GitHub, open **Packages → folio → Package settings** and make sure visibility is set to **Public** so Home Assistant can pull the image without credentials.
3. In Home Assistant, go to **Settings → Apps** (or **Add-ons**) → **Install app** (Add-on Store) → menu (`⋮`) → **Repositories**.
4. Add `https://github.com/ZePWN/Folio`, then install and start **Folio Gallery**.
5. Click **Open Web UI** (or enable **Show in sidebar**) for Ingress management. Host networking (`host_network: true`) is enabled so Folio can auto-discover Google Nest Hubs and Chromecasts on your LAN under **Manage → Overlays → Kiosk & Nest**, or you can point wall displays directly to `http://<home-assistant-ip>:3000/?kiosk=1`.

### Docker Compose

```bash
git clone https://github.com/ZePWN/Folio.git
cd Folio
docker compose up -d --build
```

- **Slideshow Display**: `http://<host>:3000/`
- **Nest Hub / Low-Memory Cast Display**: `http://<host>:3000/?mode=nest&kiosk=1`
- **Remote Management Console**: `http://<host>:3000/#/manage`
- **Health Check**: `http://<host>:3000/api/health`

All uploaded media, galleries, schedules, settings, and Nest cache files are persisted in the mounted `./folio-data:/data` volume.

### Multi-Architecture Docker Build (x86_64 & Raspberry Pi)

```bash
docker buildx build \
  --platform linux/amd64,linux/arm64,linux/arm/v7 \
  -t ghcr.io/zepwn/folio:latest --push .
```

### Local Development

Requires Node.js 20+ (plus `ffmpeg` / `ffprobe` for video processing and Nest media crushing).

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

## Display Controls, Shortcuts & URL Parameters

The slideshow launches edge-to-edge with no persistent chrome.

| Action | Input |
| --- | --- |
| Show / hide floating control bar | Tap or click canvas, or move mouse |
| Dismiss control bar | Tap canvas again or press `Esc` |
| Pause / resume slideshow | `Space` |
| Next magazine spread | `→` (Right Arrow) or swipe right |
| Swap a single panel | `←` (Left Arrow) or swipe up |
| Toggle fullscreen | `F` |
| Open management console | `M` or `S` (disabled in `?kiosk=1`) |

### URL Parameters

| Parameter | Description |
| --- | --- |
| `?kiosk=1` | Removes the Management UI completely (never loaded into memory) and applies **Overlays → Kiosk & Nest** interface rules. |
| `?mode=nest` (or `?nest=1`) | Forces low-memory Nest Mode with server-side crushed photos and videos. |
| `?nest=0` (or `?mode=standard`) | Forces full-resolution standard mode (overrides auto-detect or global Nest Mode). |

---

## Configuration & Storage

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory for `state.json`, `uploads/`, and `nest-cache/` |
| `NODE_ENV` | `development` | Set to `production` to serve the compiled `dist/` bundle |
| `GOOGLE_CLIENT_ID` | *(empty)* | Optional Google OAuth Web Client ID for client-side read-only Google Drive import (also configurable via Home Assistant add-on options as `google_client_id`) |

### Data Layout

```text
/data
├── state.json        # Galleries, schedules, photo metadata, and display settings (atomic writes)
├── uploads/          # Uploaded, HEIC-converted, ZIP-extracted, and Drive-imported media files
└── nest-cache/       # Auto-managed server-side crushed media cache for Nest Hub / Cast displays
```

### Optional Google Drive Import

Folio works completely standalone using local file and `.zip` uploads. To enable the optional **Drive & Host** browser for importing folders from Google Drive, set `GOOGLE_CLIENT_ID` (or `google_client_id` in the Home Assistant app configuration) to a Google Cloud OAuth Web Client ID with the Google Drive API enabled (`drive.readonly` scope). Access tokens stay strictly in browser memory, and imported media is saved locally to `/data/uploads` so displays keep running offline.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons
- **Backend**: Express, Server-Sent Events (SSE), native Castv2 TLS client, `bonjour-service`, Multer, `ffmpeg` / `ffprobe`, `libheif-tools` / `heic-convert`, `adm-zip`, `image-size`, `exifr`
- **Weather**: Open-Meteo Geocoding & Forecast APIs (server-cached, no API key required)
- **Containerization**: Multi-stage Node 22 Alpine Docker image (`amd64`, `arm64`, `armv7`)

---

## Image Credits

Folio ships with six curated photographs sourced from [Unsplash](https://unsplash.com/) under the [Unsplash License](https://unsplash.com/license) for offline preview across portrait and landscape mosaic frames. They may be deleted or restored anytime from the **Galleries** tab.

| Title | Collection | Orientation | Photographer |
| --- | --- | --- | --- |
| Concrete Steps in Late Sun | Architectural Minimalism | Wide 16:10 | [Declan Sun](https://unsplash.com/@declansun) on [Unsplash](https://unsplash.com/) |
| Basalt Sea Cliffs in Fog | Quiet Horizons | Landscape 3:2 | [Adam Jang](https://unsplash.com/@adamjang) on [Unsplash](https://unsplash.com/) |
| Stoneware & Linen Study | Material Studies | Portrait 2:3 | [Priscilla Du Preez](https://unsplash.com/@priscilladupreez) on [Unsplash](https://unsplash.com/) |
| Monochrome Oculus | Architectural Minimalism · Material Studies | Landscape 3:2 | [Eric Xie](https://unsplash.com/@keyitiaosuqin) on [Unsplash](https://unsplash.com/) |
| Cypress Ridge in Mist | Quiet Horizons | Portrait 3:4 | [nella n.](https://unsplash.com/@nlln8) on [Unsplash](https://unsplash.com/) |
| Ochre Dunes, Low Light | Quiet Horizons | Landscape 3:2 | [Wolfgang Hasselmann](https://unsplash.com/@wolfgang_hasselmann) on [Unsplash](https://unsplash.com/) |

All photos and videos you upload locally, extract from ZIP archives, or import from Google Drive remain stored privately on your own host and belong exclusively to their respective photographers and creators.

---

## License

Folio is free and open-source software licensed under the [GNU General Public License v3.0 (GPL-3.0-or-later)](https://www.gnu.org/licenses/gpl-3.0.en.html).

Made by [Anoka](https://anoka.no) · From Bergen ❤️
