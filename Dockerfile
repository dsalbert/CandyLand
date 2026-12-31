# Project environment image for CandyLand development.
#
# This image extends the OpenCode base image and adds the system tooling needed
# to install and run the TypeScript/Vite/Phaser project. Project npm packages
# remain declared in package.json/package-lock.json and are installed into the
# bind-mounted /workspace during development.
ARG OPENCODE_BASE_IMAGE=local/opencode-base:latest
FROM ${OPENCODE_BASE_IMAGE}

USER root

ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=development \
    NPM_CONFIG_CACHE=/home/node/.cache/npm \
    NPM_CONFIG_LOGS_DIR=/home/node/.cache/npm-logs \
    NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    PATH=/workspace/node_modules/.bin:${PATH}

# Keep this list aligned with docker-compose.yml and the project requirements.
# build-essential/python3/pkg-config cover npm packages that need native
# compilation; the other packages support HTTPS, Git, shell scripts, network
# inspection, and process/port debugging.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        bash \
        ca-certificates \
        curl \
        git \
        iproute2 \
        jq \
        lsof \
        procps \
        python3 \
        pkg-config \
        build-essential \
    && git config --system --add safe.directory /workspace \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace

# Fail early if the base image stops providing npm or drops below the Node floor.
RUN node --version \
    && node -e "const [major, minor] = process.versions.node.split('.').map(Number); if (major < 22 || (major === 22 && minor < 20)) { console.error('Node.js >= 22.20.0 is required, found ' + process.versions.node); process.exit(1); }" \
    && npm --version

# Vite dev server and preview server. Compose publishes these to the host.
# Project dev/preview scripts bind 0.0.0.0 so published ports are reachable.
# The host Node toolchain must satisfy package.json engines (>=22.20.0).
EXPOSE 5173 4173

USER node
