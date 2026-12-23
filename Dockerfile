# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

FROM oven/bun:1.4.5-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643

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
