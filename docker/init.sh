#!/bin/sh
# One-shot: create/update DB schemas, then seed menus, permissions and admin user.
set -e
echo "[init] Pushing main schema..."
npx prisma db push --schema=prisma/schema.prisma --config=prisma/prisma.config.ts
echo "[init] Pushing MDR schema..."
npx prisma db push --schema=prisma-mdr/schema.prisma --config=prisma-mdr/prisma.config.ts
echo "[init] Seeding..."
npx prisma db seed --schema=prisma/schema.prisma --config=prisma/prisma.config.ts
echo "[init] Moving stored secrets to AES-256-GCM (only legacy values)..."
npx tsx prisma/reencrypt.ts || echo "[init] Re-encryption skipped."
echo "[init] Done."
