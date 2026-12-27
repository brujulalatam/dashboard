# syntax=docker/dockerfile:1

# --- Build: install everything, build the standalone server -------------------
FROM node:22-slim AS build
WORKDIR /app

# PUBLIC_* values are written into the browser bundle, so they are build
# arguments. The defaults are production's.
ARG PUBLIC_MARKETPLACE_URL=https://api.agentbrujula.com
ARG PUBLIC_MCP_META_URL=https://mcp.agentbrujula.com
ARG PUBLIC_LANDING_URL=https://agentbrujula.com
ARG PUBLIC_APP_URL=https://app.agentbrujula.com
ARG PUBLIC_STELLAR_NETWORK=TESTNET
ARG PUBLIC_HORIZON_URL=
ARG PUBLIC_PAYMENT_PROVIDER=trustless-work
ARG PUBLIC_TRUSTLESS_WORK_WASM_HASHES=
ARG PUBLIC_COSMOS_APP_ID=
ARG PUBLIC_COSMOS_API=https://api.cosmospay.lat/cosmos-api
ARG PUBLIC_COSMOS_ENV=prod
ENV PUBLIC_MARKETPLACE_URL=$PUBLIC_MARKETPLACE_URL \
    PUBLIC_MCP_META_URL=$PUBLIC_MCP_META_URL \
    PUBLIC_LANDING_URL=$PUBLIC_LANDING_URL \
    PUBLIC_APP_URL=$PUBLIC_APP_URL \
    PUBLIC_STELLAR_NETWORK=$PUBLIC_STELLAR_NETWORK \
    PUBLIC_HORIZON_URL=$PUBLIC_HORIZON_URL \
    PUBLIC_PAYMENT_PROVIDER=$PUBLIC_PAYMENT_PROVIDER \
    PUBLIC_TRUSTLESS_WORK_WASM_HASHES=$PUBLIC_TRUSTLESS_WORK_WASM_HASHES \
    PUBLIC_COSMOS_APP_ID=$PUBLIC_COSMOS_APP_ID \
    PUBLIC_COSMOS_API=$PUBLIC_COSMOS_API \
    PUBLIC_COSMOS_ENV=$PUBLIC_COSMOS_ENV

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev

# --- Run: only the built server and its runtime dependencies ------------------
FROM node:22-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3002

COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist

USER node
EXPOSE 3002

# The login page renders without a session or the API, so it answers as long
# as the server is up.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3002) + '/login').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "./dist/server/entry.mjs"]
