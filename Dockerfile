# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d

WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data

COPY package.json bun.lock ./
COPY patches ./patches
RUN bun install --frozen-lockfile --production

COPY src ./src

RUN mkdir /data && chown bun:bun /data
USER bun
VOLUME /data
EXPOSE 3000

CMD ["bun", "src/index.ts"]
