# syntax=docker/dockerfile:1
# Base images are pinned by digest so a rebuild runs the same bytes. The readable tag stays in
# front of the digest so Dependabot's docker ecosystem can see the version and bump both.
# node:24-alpine is Node 24.22.3 on Alpine 3.24 (built 2026-11-11). The digest is the
# multi-arch index, so linux/amd64 (CI, Railway) and linux/arm64 (image.yml) both resolve.
FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4 AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
# Railway passes its commit as a build argument; next.config.ts uses it as the deployment id.
ARG RAILWAY_GIT_COMMIT_SHA
COPY . .
RUN npm run build

# The same node:24-alpine digest as the builder stage.
FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4
WORKDIR /app
# Set BRAIN_URL at run time: one image serves any domain.
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
