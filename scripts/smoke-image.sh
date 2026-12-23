#!/usr/bin/env bash
# Starts the image as the chart runs it (read-only root, no capabilities, /data volume)
# and checks that it serves its health check and status page as a non-root user.
set -euo pipefail

image=${1:?Usage: scripts/smoke-image.sh IMAGE}
name="garmin2opendiving-smoke-$$"
volume="${name}-data"
cleanup() {
  result=$?
  if (( result != 0 )); then docker logs "$name" >&2 || true; fi
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
  exit "$result"
}
trap cleanup EXIT

docker volume create "$volume" >/dev/null
docker run -d --name "$name" \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=volume,source=${volume},target=/data" \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  -e OPENDIVING_URL=https://opendiving.invalid \
  -e OPENDIVING_API_KEY=odk_smoke \
  -e GARMIN_EMAIL=smoke@example.com \
  -e GARMIN_PASSWORD=smoke \
  "$image" >/dev/null

for _ in {1..30}; do
  if docker exec "$name" bun -e \
    'const r = await fetch("http://127.0.0.1:3000/healthz"); if (!r.ok) process.exit(1)' \
    >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
[[ ${ready:-} ]] || { echo 'Container did not become healthy' >&2; exit 1; }

docker exec "$name" bun -e '
  if (process.getuid() === 0) throw new Error("Server must run as non-root")
  await Bun.write("/data/.smoke", "ok")
  const page = await fetch("http://127.0.0.1:3000/")
  const html = await page.text()
  if (!page.ok || !html.includes("Garmin → OpenDiving")) throw new Error(`Status page: ${page.status}`)
'
echo 'Image smoke test passed'
