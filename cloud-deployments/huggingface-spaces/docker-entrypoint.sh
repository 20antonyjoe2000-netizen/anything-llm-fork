#!/bin/bash

# Hugging Face Spaces entrypoint for AnythingLLM.
#
# HF Spaces run the container as UID 1000 and mount the persistent Storage
# Bucket at /data (available only at runtime, not at build time). We point the
# app's storage directory at /data and then boot the server + collector in the
# same container (only one port is exposed: SERVER_PORT / app_port 7860).

export HOME=/app

# ---- Persistent storage setup -------------------------------------------------
# The app's DB (Prisma SQLite) is hardcoded to "file:../storage/anythingllm.db"
# relative to server/prisma/, so it always lands in /app/server/storage. By
# symlinking that directory to /data/storage, the DB, documents, vector cache,
# LanceDB tables and original-documents all persist across restarts.
mkdir -p /data/storage

if [ ! -L /app/server/storage ]; then
  rm -rf /app/server/storage
  ln -sfn /data/storage /app/server/storage
fi

# The collector's staging dirs are dockerignored, so ensure they exist.
mkdir -p /app/collector/hotdir /app/collector/outputs

export STORAGE_DIR="/app/server/storage"
export SERVER_PORT="${SERVER_PORT:-7860}"

# ---- Boot ---------------------------------------------------------------------
{
  cd /app/server/ &&
    # Disable Prisma CLI telemetry (https://www.prisma.io/docs/orm/tools/prisma-cli#how-to-opt-out-of-data-collection)
    export CHECKPOINT_DISABLE=1 &&
    npx prisma generate --schema=./prisma/schema.prisma &&
    npx prisma migrate deploy --schema=./prisma/schema.prisma &&
    node /app/server/index.js
} &
{ node /app/collector/index.js; } &
wait -n
exit $?
