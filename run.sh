#!/bin/sh
set -eu

export NODE_ENV=production
export DATA_DIR=/data
export PORT="${PORT:-3000}"

mkdir -p /data/uploads

exec npx tsx server.ts
