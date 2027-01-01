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
    PLAYWRIGHT_BROWSERS_PATH=/home/node/.cache/ms-playwright \
    WORKTREES_DIR=/home/node/worktrees \
    PATH=/workspace/node_modules/.bin:${PATH}

# Keep this list aligned with docker-compose.yml and the project requirements.
# build-essential/python3/pkg-config cover npm packages that need native
# compilation; the other packages support HTTPS, Git over SSH, shell scripts,
# network inspection, and process/port debugging. The Playwright browser runtime
# libraries below cover the complete Debian 12 dependency sets for Chromium
# and the opt-in Firefox project (GTK3, dbus-glib, gdk-pixbuf, Pango/Cairo,
# xcb-shm/X input libs, and GStreamer's libavcodec59); browser binaries
# themselves are installed into PLAYWRIGHT_BROWSERS_PATH at runtime because
# npm deps live on the workspace bind mount and the root filesystem is
# read-only.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        bash \
        ca-certificates \
        curl \
        git \
        iproute2 \
        jq \
        lsof \
        openssh-client \
        procps \
        python3 \
        pkg-config \
        build-essential \
        fontconfig \
        fonts-dejavu-core \
        fonts-liberation \
        libasound2 \
        libatk-bridge2.0-0 \
        libatk1.0-0 \
        libatspi2.0-0 \
        libavcodec59 \
        libcairo-gobject2 \
        libcairo2 \
        libcups2 \
        libdbus-1-3 \
        libdbus-glib-1-2 \
        libdrm2 \
        libegl1 \
        libfontconfig1 \
        libfreetype6 \
        libgbm1 \
        libgdk-pixbuf-2.0-0 \
        libglib2.0-0 \
        libgles2 \
        libgtk-3-0 \
        libharfbuzz0b \
        libnspr4 \
        libnss3 \
        libpango-1.0-0 \
        libpangocairo-1.0-0 \
        libx11-6 \
        libx11-xcb1 \
        libxcb-shm0 \
        libxcb1 \
        libxcomposite1 \
        libxcursor1 \
        libxdamage1 \
        libxext6 \
        libxfixes3 \
        libxi6 \
        libxkbcommon0 \
        libxrandr2 \
        libxrender1 \
        libxshmfence1 \
        libxtst6 \
        xvfb \
    && git config --system --add safe.directory /workspace \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace

# Persistent host-mounted directory for Git worktrees used by parallel workers.
# The mountpoint is created in the image with node ownership because the root
# filesystem is read-only at runtime.
RUN mkdir -p /home/node/worktrees \
    && chown node:node /home/node/worktrees

# Fail early if the base image stops providing npm or drops below the Node floor.
RUN node --version \
    && node -e "const [major, minor] = process.versions.node.split('.').map(Number); if (major < 22 || (major === 22 && minor < 20)) { console.error('Node.js >= 22.20.0 is required, found ' + process.versions.node); process.exit(1); }" \
    && npm --version

# Vite dev server and preview server. Compose publishes these to the host.
# Project dev/preview scripts bind 0.0.0.0 so published ports are reachable.
# The host Node toolchain must satisfy package.json engines (>=22.20.0).
EXPOSE 5173 4173

USER node
