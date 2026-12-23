<h1 align="center">garmin2opendiving</h1>

<p align="center">
  Brings new dives from Garmin Connect into <a href="https://github.com/opendiving/opendiving">OpenDiving</a>
  every 30 minutes, so a dive on a Descent watch shows up in your log without a manual import.
</p>

<p align="center">
  <a href="#docker-compose">Docker Compose</a> ·
  <a href="#kubernetes">Kubernetes</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <a href="https://github.com/michidk/garmin2opendiving/actions/workflows/ci.yml"><img src="https://github.com/michidk/garmin2opendiving/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
</p>

<p align="center">
  <img src="docs/images/status-page.webp" width="800" alt="Status page showing Garmin connected, 143 dives synced, the next scheduled run and a table of recent runs with their OpenDiving outcomes">
</p>

Every 30 minutes it lists your dive activities on Garmin Connect, downloads the original FIT
file of each one it has not sent yet, and imports them through OpenDiving's
`POST /api/v1/imports?apply=true`. A small status page behind
[Hodor](https://github.com/michidk/hodor) shows whether Garmin is connected, recent runs and
what OpenDiving made of each upload, and has a **Sync now** button. The screenshot above uses
sample data.

- **Safe to repeat.** OpenDiving identifies a dive by its FIT bytes, so a file it already has
  is reported `unchanged` instead of duplicated, and each upload carries an `Idempotency-Key`.
  The first run backfills every Garmin dive; set `SYNC_SINCE` to skip older ones.
- **Within OpenDiving's limits.** Dives go up in batches of 20 per request. If OpenDiving
  refuses a batch (rate limit, storage limit), the run records the error and the next run picks
  the same dives up again.
- **Garmin MFA.** When Garmin asks for a code, the status page shows a field for it. The
  resulting session is stored in the data volume and refreshed automatically, so the code is
  needed only once. If Garmin later rejects the session, the bridge signs in again.
- **Manual dives are skipped.** Dives logged by hand in the Garmin Dive app have no FIT file;
  the run lists them as refused and does not try them again.

## Configuration

All configuration is environment variables; [`.env.example`](.env.example) lists them.

| Variable | Default | |
| --- | --- | --- |
| `OPENDIVING_URL` | — | Instance origin, e.g. `https://opendiving.example.com` |
| `OPENDIVING_API_KEY` | — | Created under OpenDiving → Settings → API keys, with `import:write` and `files:write` |
| `GARMIN_EMAIL`, `GARMIN_PASSWORD` | — | Garmin Connect account |
| `GARMIN_DOMAIN` | `garmin.com` | `garmin.cn` for Garmin China accounts |
| `SYNC_INTERVAL_MINUTES` | `30` | |
| `SYNC_SINCE` | — | `YYYY-MM-DD`; dives that started earlier are skipped |
| `DATA_DIR` | `./data` (`/data` in the image) | Holds `state.json`: the Garmin session and the IDs already sent |
| `PORT` | `3000` | |

## Docker Compose

```bash
cp .env.example .env   # fill in the values
docker compose up -d
```

The status page is on `http://localhost:3000`, behind Hodor's password (`HODOR_PASSWORD`).

## Kubernetes

The Helm chart in [`charts/`](charts) runs one replica with a small PVC for the state file and
Hodor as a sidecar.

```bash
helm install garmin2opendiving charts \
  --set config.opendivingUrl=https://opendiving.example.com \
  --set existingSecret=garmin2opendiving \
  --set hodor.password=change-me
```

`existingSecret` holds `OPENDIVING_API_KEY`, `GARMIN_EMAIL` and `GARMIN_PASSWORD`; without it,
set `secrets.*` and the chart creates the Secret. See [`charts/values.yaml`](charts/values.yaml)
for the ingress and Hodor options.

## Images and releases

CI (`.github/workflows/ci.yml`) runs the checks, builds the image and smoke-tests it read-only
as a non-root user, then publishes a multi-arch (amd64, arm64) image to
`ghcr.io/michidk/garmin2opendiving`. Every push to `main` publishes `latest` and
`sha-<short SHA>`; pull requests build without pushing.

To release, run the **Release** workflow on `main`. It tags the tested commit `vX.Y.Z` from the
Conventional Commits since the last tag and publishes release notes; the tag build publishes
`X.Y.Z` and `X.Y`. The chart defaults the image tag to its `appVersion`, so set `image.tag`
(or a digest pin) when deploying a newer release.

## Development

```bash
bun install
bun run dev      # needs the variables above, e.g. in .env
bun run verify   # Biome, TypeScript, tests, Helm lint
```

## License

[MIT](LICENSE)
