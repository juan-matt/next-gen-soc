#!/bin/sh
# One-shot for the demo container (Other > Demo Environment): create/update the
# demo database schemas, seed menus and permissions (no admin user: accounts are
# copied from the main AgenticSOC on entry), then rebuild the sample data.
set -e
case "$DATABASE_NAME" in *demo*) ;; *) echo "[init-demo] DATABASE_NAME must be a demo database"; exit 1 ;; esac
echo "[init-demo] Pushing main schema to $DATABASE_NAME..."
npx prisma db push --schema=prisma/schema.prisma --config=prisma/prisma.config.ts
echo "[init-demo] Pushing MDR schema to $DATABASE_NAME_MDR..."
npx prisma db push --schema=prisma-mdr/schema.prisma --config=prisma-mdr/prisma.config.ts
echo "[init-demo] Seeding menus and permissions..."
npx prisma db seed --schema=prisma/schema.prisma --config=prisma/prisma.config.ts
echo "[init-demo] Building sample data..."
# The seed imports server utilities guarded by "server-only", which the
# production image does not ship (Next.js bundles it). An empty stand-in, in
# this one-shot container only.
if [ ! -f node_modules/server-only/package.json ]; then
  mkdir -p node_modules/server-only
  echo '{"name":"server-only","version":"0.0.0","main":"index.js"}' > node_modules/server-only/package.json
  : > node_modules/server-only/index.js
fi
NODE_OPTIONS=--conditions=react-server npx tsx prisma/demo-seed.ts
echo "[init-demo] Done."
