# Builds and serves the light-room speed test. Nothing is installed on the host.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY spikes/light-room/package.json spikes/light-room/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
COPY spikes/light-room/ ./
RUN npm run check && npm run build

FROM build AS serve
USER node
EXPOSE 5180
CMD ["npx", "vite", "preview", "--host", "0.0.0.0", "--port", "5180", "--strictPort"]
