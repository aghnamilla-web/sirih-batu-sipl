# SIRIH-BATU frontend: Vite build, served by nginx.
# Build context is the repository root (docker-compose.yml), because the build copies the
# processed GeoJSON from data/processed/vector into public/data/vector (scripts/sync-vector.mjs).

FROM node:20-alpine AS build
WORKDIR /repo/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY data/processed/vector /repo/data/processed/vector
# The browser calls the API at this address; it is baked into the bundle at build time.
ARG API_BASE_URL=http://localhost:8000
ENV VITE_API_BASE_URL=${API_BASE_URL}
RUN npm run build && npm run check:bundle

FROM nginx:1.27-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/frontend/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
