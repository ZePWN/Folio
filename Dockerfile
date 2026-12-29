# Multi-architecture Dockerfile for Folio (linux/amd64, linux/arm64, linux/arm/v7)
# Build frontend & pure-JS server bundle natively on BUILDPLATFORM for speed and reliability
FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund --legacy-peer-deps

COPY . .
RUN npm run build
RUN npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=server.mjs

# Install only the pure-JS server runtime dependencies (no Vite/Tailwind/native binaries)
RUN mkdir -p /app/runner-deps && node -e "\
const fs = require('fs'); \
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')); \
const keep = ['adm-zip', 'bonjour-service', 'dotenv', 'exifr', 'express', 'heic-convert', 'image-size', 'multer']; \
const out = { \
  name: 'folio-server', \
  private: true, \
  type: 'module', \
  dependencies: Object.fromEntries(keep.map((k) => [k, pkg.dependencies[k]])) \
}; \
fs.writeFileSync('/app/runner-deps/package.json', JSON.stringify(out, null, 2));" \
  && npm --prefix /app/runner-deps install --omit=dev --no-audit --no-fund

FROM node:22-alpine AS runner
WORKDIR /app

RUN apk add --no-cache ffmpeg libheif-tools

LABEL org.opencontainers.image.source="https://github.com/ZePWN/Folio"
LABEL org.opencontainers.image.description="Minimalist magazine-style digital art gallery and screensaver"
LABEL org.opencontainers.image.licenses="GPL-3.0-or-later"

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/data

COPY --from=builder /app/runner-deps/package.json ./package.json
COPY --from=builder /app/runner-deps/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.mjs ./server.mjs
COPY --from=builder /app/src/assets ./src/assets

RUN mkdir -p /data/uploads

VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.mjs"]
