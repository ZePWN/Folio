# Changelog

## 1.3.0

- Added a **Focus Crosshair** editor for photos and videos so you can set exactly which region stays centered when media is cropped or framed in mosaic panels and full-bleed displays.
- Added a **Quick-Focus** crosshair button directly on library cards (highlighted in amber when a custom focal point is active) alongside the full **Edit** modal.
- Included live **Wide (16:9)**, **Square (1:1)**, and **Portrait (2:3)** crop previews, keyboard arrow nudging, and a dedicated video play/pause and timeline scrub bar inside the focus editor.
- Focal point changes sync live across all connected displays via Server-Sent Events (SSE) without disrupting active spreads, while preserving standard Ken Burns pan motion.
- Fixed photos appearing double-rotated on Google Nest Hub by disabling duplicate FFmpeg auto-rotation (`-noautorotate`), handling all 8 EXIF orientation values explicitly, and invalidating stale Nest image caches (`img-v2`).

## 1.2.1

- Fixed a Home Assistant App Store manifest validation issue (`webui` format) so updates appear reliably when scanning the repository.
- Added the built-in **Direct Cast & Dashboard Switcher** using native Google Cast v2 (`TLS` + protobuf) with LAN auto-discovery (`mDNS`), manual IP fallback, multiple saved displays, built-in Cast Receiver keep-alive (`disableIdleTimeout`), configurable auto-return from dashboards back to Folio, and Home Assistant `rest_command` webhooks.

## 1.2.0

- Added **Nest Hub & Kiosk Mode** with server-side media crushing (`Ultra-Light`, `Balanced`, `Crisp`), optional video audio stripping or poster-frame-only mode, automatic `CrKey` detection, code-split `?kiosk=1` bundles, simplified low-RAM transitions, and background Nest cache pre-warming with an LRU disk limit.
- Added resilient sequential uploads with automatic `HEIC`/`HEIF` to JPEG conversion (preserving EXIF) across local uploads, ZIP archives, and Google Drive imports.

## 1.1.0

- Added video support (`.mp4`, `.mov`, `.webm`, `.m4v`), including videos inside uploaded ZIP archives.
- Server-side `ffmpeg` automatically trims clips longer than 30 seconds to 30s, optimizes web playback (`+faststart`), and extracts JPEG poster thumbnails.
- Enforces at most one video playing on screen at a time, while allowing one surrounding photo to use Ken Burns motion alongside it.
- Added **Video Playback** setting to choose between **Loop Until Swap** and **Play Once & Swap**, plus a global muted-by-default sound toggle in Display settings.
- Added mobile touch gestures: swipe right for next magazine spread, swipe up to swap a single panel.
- Switched optional Google Drive import to direct Google Identity Services configured via Home Assistant app options (`google_client_id`) or `GOOGLE_CLIENT_ID`—no Firebase config required in the repository.

## 1.0.0

- Initial Home Assistant App Store release with multi-architecture support (`amd64`, `aarch64`, `armv7`).
- Full-bleed dynamic magazine mosaic slideshow with orientation-aware aspect ratio matching, single-frame Ken Burns motion, and organic frame splits.
- Unified Galleries workspace with drag-and-drop image/ZIP uploads, gallery editing, cover selection, and time-based schedules.
- Home Assistant Ingress support plus `?kiosk=1` wall-display mode.
- Optional clock, Open-Meteo weather, EXIF metadata overlays, nighttime dimming, and OLED burn-in pixel shift.
