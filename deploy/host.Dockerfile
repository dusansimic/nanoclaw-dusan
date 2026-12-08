# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
# NanoClaw host image. Build context: repository root.
#   docker build -f deploy/host.Dockerfile --build-arg AGENT_IMAGE=<agent ref> .
#
# The code is baked in. The machine only supplies state (data, groups, logs,
# store, templates, config, home) through bind mounts. See deploy/README.md.
# Same base image as container/Dockerfile; bump both together.

ARG NODE_IMAGE=node:22.23.5-slim@sha256:e9f565d32859f0cbfb52125eafe8be39390f24dac302dc3cdf566e8ba3ab21ee

# ---- Builder ----------------------------------------------------------------
FROM ${NODE_IMAGE} AS builder
# Keep in lockstep with package.json "packageManager".
ARG PNPM_VERSION=10.34.9
ENV COREPACK_HOME=/usr/local/share/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable \
 && corepack prepare pnpm@${PNPM_VERSION} --activate

WORKDIR /app
# Manifests first so the dependency layer caches across source edits.
# Build scripts run only for packages in onlyBuiltDependencies (pnpm-workspace.yaml).
# Dev dependencies stay: setup steps and `ncl` run through tsx.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
# better-sqlite3 compiles with node-gyp in its install script. Fail the build
# early if the native module does not load.
RUN node -e "require('better-sqlite3')"

COPY . .
RUN pnpm run build

# ---- Runtime ----------------------------------------------------------------
FROM ${NODE_IMAGE}
ARG PNPM_VERSION=10.34.9
ARG AGENT_IMAGE
RUN test -n "$AGENT_IMAGE" || (echo "AGENT_IMAGE build arg is required" >&2; exit 1)

# docker-ce-cli + buildx: the host starts agent containers through the socket.
# tini is PID 1 together with compose "init: true" (harmless when both exist).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg tini \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc \
 && chmod a+r /etc/apt/keyrings/docker.asc \
 && . /etc/os-release \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian ${VERSION_CODENAME} stable" \
      > /etc/apt/sources.list.d/docker.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends docker-ce-cli docker-buildx-plugin \
 && apt-get purge -y gnupg && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/*

# pnpm via corepack. The cache is in the image and world-readable because the
# container runs as an arbitrary uid and $HOME is a mounted state dir.
ENV COREPACK_HOME=/usr/local/share/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable \
 && corepack prepare pnpm@${PNPM_VERSION} --activate \
 && chmod -R a+rX "$COREPACK_HOME"

WORKDIR /app
COPY --from=builder /app /app

# State directories are bind mounts at run time. /app/.env points into the
# config mount, so setup writes secrets to state, never to the image.
RUN mkdir -p data groups logs store templates config \
 && ln -sfn /app/config/.env /app/.env
COPY deploy/host-entrypoint.sh /usr/local/bin/host-entrypoint.sh
RUN chmod 0755 /usr/local/bin/host-entrypoint.sh

ENV CONTAINER_IMAGE=${AGENT_IMAGE} \
    NANOCLAW_AGENT_SOURCE=image \
    NODE_ENV=production
LABEL dev.nanoclaw.agent-image="${AGENT_IMAGE}"

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/host-entrypoint.sh"]
