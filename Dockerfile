# CampusFest Sponsor Growth Center. Build from the submission-b folder:  docker compose up --build
FROM node:20-bookworm-slim AS build
WORKDIR /srv/submission-b
COPY app/package.json app/package-lock.json app/
RUN cd app && npm ci --no-audit --no-fund
COPY data/original data/original
COPY strategy/model strategy/model
COPY app app
RUN cd app && npm run build && npm prune --omit=dev

FROM node:20-bookworm-slim
ENV NODE_ENV=production PORT=3000 PGLITE_DIR=/data/pglite
WORKDIR /srv/submission-b
COPY --from=build /srv/submission-b /srv/submission-b
VOLUME ["/data"]
EXPOSE 3000
WORKDIR /srv/submission-b/app
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
