# Changelog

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
