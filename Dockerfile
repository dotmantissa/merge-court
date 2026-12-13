# syntax=docker/dockerfile:1

FROM node:20-bookworm-slim AS deps
WORKDIR /app/web
ENV NEXT_TELEMETRY_DISABLED=1
COPY web/package.json web/package-lock.json ./
RUN npm ci

FROM deps AS builder
WORKDIR /app/web
COPY web/ ./
ARG NEXT_PUBLIC_PRIVY_APP_ID
ENV NEXT_PUBLIC_PRIVY_APP_ID=$NEXT_PUBLIC_PRIVY_APP_ID
RUN npm run build

FROM node:20-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/web/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]

FROM node:20-bookworm-slim AS worker
WORKDIR /app/web
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    WORKER_HEALTH_PORT=3001
COPY --from=builder --chown=node:node /app/web/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/web/src ./src
COPY --from=builder --chown=node:node /app/web/package.json ./package.json
COPY --from=builder --chown=node:node /app/web/tsconfig.json ./tsconfig.json
USER node
EXPOSE 3001
CMD ["npm", "run", "worker"]
