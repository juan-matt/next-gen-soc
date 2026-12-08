# AgenticSOC — Next.js web app + Express scheduler (same image, different command)
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
# package-lock.json is out of sync with package.json, so `npm ci` fails; use install.
RUN npm install --no-audit --no-fund --loglevel=error

FROM deps AS build
COPY . .
RUN npx prisma generate --schema=prisma/schema.prisma \
 && npx prisma generate --schema=prisma-mdr/schema.prisma \
 && npx next build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    TZ=Asia/Jakarta
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tzdata \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /app /app
EXPOSE 3000 3002
CMD ["npx", "next", "start", "-p", "3000"]
