# Folio Gallery

Minimalist, magazine-style digital art gallery and screensaver with dynamic aspect-ratio layouts, live remote management, weather, and EXIF overlays.

## Accessing Folio

- **Home Assistant Sidebar (Ingress)**: Click **Open Web UI** or enable **Show in sidebar** to manage galleries, upload photos, and tune display settings directly inside Home Assistant.
- **Direct URL for Wall Displays & Tablets**:
  - Slideshow canvas: `http://<home-assistant-ip>:3000/`
  - Kiosk mode (hides subtle corner settings icon): `http://<home-assistant-ip>:3000/?kiosk=1`
  - Remote management console: `http://<home-assistant-ip>:3000/#/manage`

## Persistent Storage

All uploaded photos, ZIP-extracted images, galleries, schedules, and display settings are stored automatically inside the add-on's persistent `/data` volume and included in Home Assistant backups.

## Casting & Dashboards

- Embed `http://<home-assistant-ip>:3000/?kiosk=1` in a full-bleed Dashboard Webpage card (or panel view) for wall tablets and kiosk browsers.
- For Google Cast / Nest Hub displays, use an HTTPS reverse proxy URL in a Webpage card and cast the view with `cast.show_lovelace_view` (use a LAN IP or resolvable domain rather than `.local`).

## Optional Google Drive Import

1. In Google Cloud Console, enable the **Google Drive API** and create an **OAuth 2.0 Client ID (Web application)**.
2. Add your Home Assistant / Folio URL under **Authorized JavaScript origins** (e.g. `https://home.example.com` or `http://homeassistant.local:8123`).
3. Paste the Client ID (`*.apps.googleusercontent.com`) into **Configuration → Google OAuth Client ID (Optional)** and restart the app.

## Keyboard & Touch Controls

- **Tap / click canvas**: Toggle floating control bar
- **Swipe right (touch)**: Next magazine spread
- **Swipe up (touch)**: Swap a single panel
- **`Space`**: Pause / resume slideshow
- **`→` / `←`**: Next spread / swap a single panel
- **`F`**: Toggle fullscreen
- **`M` or `S`**: Open management console
