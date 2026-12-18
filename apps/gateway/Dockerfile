FROM node:24-alpine AS base
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY apps/gateway/package.json apps/gateway/
COPY apps/dashboard/package.json apps/dashboard/
RUN npm ci --workspace @llm-gateway/gateway --include-workspace-root
COPY tsconfig.base.json ./
COPY apps/gateway/tsconfig.json apps/gateway/
COPY apps/gateway/src apps/gateway/src
RUN npm run build --workspace @llm-gateway/gateway

FROM base AS dependencies
COPY package.json package-lock.json ./
COPY apps/gateway/package.json apps/gateway/
COPY apps/dashboard/package.json apps/dashboard/
RUN npm ci --omit=dev --workspace @llm-gateway/gateway

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=dependencies /app/package.json ./
COPY --from=dependencies /app/node_modules node_modules
COPY apps/gateway/package.json apps/gateway/
COPY apps/gateway/migrations apps/gateway/migrations
COPY --from=build /app/apps/gateway/dist apps/gateway/dist
USER node
EXPOSE 3000
CMD ["node", "apps/gateway/dist/server.js"]
