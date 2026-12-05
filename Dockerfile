# syntax=docker/dockerfile:1
# Debrief in a container: `docker compose up`, then http://localhost:8080.
#
# Three stages, so the image that serves the site holds nothing but the built files:
#   deps  installs exactly what package-lock.json says (git is here because @jhmcubed/timeline comes from GitHub);
#   build runs the typecheck and all the tests, then builds: an image can't be made from code that fails them;
#   (last) nginx, unprivileged (port 8080, no root), serving dist/ with the same answers Cloudflare Pages gives.
# `docker build --target build .` stops after the tests and the build, which is what CI's container job checks first.

FROM node:22-bookworm AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
RUN npm run typecheck && npm test && npm run build

FROM nginxinc/nginx-unprivileged:1.30-alpine
LABEL org.opencontainers.image.source="https://github.com/jhmcubed/debrief" \
      org.opencontainers.image.description="Debrief: study a recorded Old School RuneScape boss fight, tick by tick." \
      org.opencontainers.image.licenses="MIT"
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
