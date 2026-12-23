# Folio — Dynamic Gallery & Screensaver

Folio runs on x86_64 servers, ARM64/ARMv7 Raspberry Pi boards, and as a Home Assistant Add-on.

## Docker Compose

```bash
docker compose up -d --build
```

- Display canvas: `http://<host>:3000/`
- Remote management console: `http://<host>:3000/#/manage`
- Persistent data volume: `/data` (stores `state.json` and uploaded images under `/data/uploads`)

## Multi-Architecture Image Build

```bash
docker buildx build \
  --platform linux/amd64,linux/arm64,linux/arm/v7 \
  -t your-registry/folio:latest --push .
```

Because ZIP archive extraction, image dimension parsing, and EXIF reading use pure-JavaScript libraries (`adm-zip`, `image-size`, `exifr`), no native C++ compilation is required on ARM devices.

## Home Assistant Add-on

Copy this repository into your Home Assistant `/addons/folio_gallery` directory, reload the Add-on Store, install **Folio Gallery**, and start it. Port `3000` hosts both the full-bleed screensaver display and the remote management console.
