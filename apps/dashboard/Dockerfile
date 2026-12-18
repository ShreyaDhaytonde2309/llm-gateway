FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/gateway/package.json apps/gateway/
COPY apps/dashboard/package.json apps/dashboard/
RUN npm ci --workspace @llm-gateway/dashboard --include-workspace-root
COPY tsconfig.base.json ./
COPY apps/dashboard apps/dashboard
RUN npm run build --workspace @llm-gateway/dashboard

FROM nginx:1.29-alpine
ENV GATEWAY_URL=http://gateway:3000
COPY apps/dashboard/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/dashboard/dist /usr/share/nginx/html
EXPOSE 80
