<h1 align="center">garmin2opendiving</h1>

<p align="center">
  Copies your dives from Garmin Connect into <a href="https://github.com/opendiving/opendiving">OpenDiving</a>
  on a schedule, so a dive logged on a Garmin watch or dive computer appears in your
  OpenDiving log without a manual import.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#kubernetes">Kubernetes</a> ·
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <a href="https://github.com/michidk/garmin2opendiving/actions/workflows/ci.yml"><img src="https://github.com/michidk/garmin2opendiving/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
</p>

<p align="center">
  <img src="docs/images/status-page.webp" width="800" alt="Status page showing Garmin connected, 143 dives synced, the next scheduled run and a table of recent runs with their OpenDiving outcomes">
</p>

Every 30 minutes the bridge lists the diving activities in your Garmin Connect account,
downloads the original FIT file of each one it has not sent yet, and imports them into your
OpenDiving account through its import API. A small status page, protected by
[Hodor](https://github.com/michidk/hodor), shows whether Garmin is connected, the recent runs
and what OpenDiving made of each upload, and has a **Sync now** button. The screenshot above
uses sample data.

- **Every dive type.** Garmin files single-gas, multi-gas, gauge, apnea and CCR dives as
  diving activities, and all of them are synced. Dives entered by hand in Garmin Connect are
  synced too, because Garmin keeps a FIT file for them. An activity without an original file
  is listed as refused and not tried again.
- **Safe to repeat.** OpenDiving recognises a dive by its file, so a dive it already holds is
  reported `unchanged` instead of duplicated, and every upload carries an `Idempotency-Key`.
  The first run backfills your whole Garmin history; set `SYNC_SINCE` to skip older dives.
- **Within OpenDiving's limits.** Dives go up in batches of 20. If OpenDiving refuses a batch,
  for example with a rate limit, the run shows the error and the next run sends the same dives
  again.
- **Garmin MFA.** When Garmin asks for a code, the status page shows a field for it. The
  session is stored in the data volume and refreshed automatically, so the code is needed only
  once. If Garmin later rejects the session, the bridge signs in again.

## Quick start

You need Docker with Compose, a Garmin Connect account and an OpenDiving account. In
OpenDiving, create an API key under **Settings → API keys** with the **Imports** and **Files**
permissions (`import:write` and `files:write`).

```bash
git clone https://github.com/michidk/garmin2opendiving.git
cd garmin2opendiving
cp .env.example .env   # fill in the OpenDiving, Garmin and Hodor values
docker compose up -d
```

Open `http://localhost:3000` and sign in with `HODOR_PASSWORD`. The first sync starts right
away; its result appears under **Recent runs**, and new dives show up in your OpenDiving log.

## Configuration

The bridge reads environment variables; [`.env.example`](.env.example) lists them with
comments.

| Variable | Default | Description |
| --- | --- | --- |
| `OPENDIVING_URL` | — | Your OpenDiving instance, for example `https://opendiving.app` |
| `OPENDIVING_API_KEY` | — | API key with `import:write` and `files:write`, starting with `odk_` |
| `GARMIN_EMAIL`, `GARMIN_PASSWORD` | — | Garmin Connect account |
| `GARMIN_DOMAIN` | `garmin.com` | `garmin.cn` for Garmin China accounts |
| `SYNC_INTERVAL_MINUTES` | `30` | Minutes between scheduled runs |
| `SYNC_SINCE` | — | `YYYY-MM-DD`; dives that started earlier are never uploaded |
| `DATA_DIR` | `./data` (`/data` in the image) | Holds `state.json`: the Garmin session and the activities already sent |
| `PORT` | `3000` | Port of the status page |

With Docker Compose, `HODOR_PASSWORD` and `HODOR_SECRET` configure the password gate in front
of the status page, and `HODOR_PORT` changes the published port.

## Kubernetes

The Helm chart in [`charts/`](charts) runs one replica with a small volume for the state file
and Hodor as a sidecar.

```bash
helm install garmin2opendiving ./charts \
  --set config.opendivingUrl=https://opendiving.app \
  --set existingSecret=garmin2opendiving \
  --set hodor.password=change-me
```

The `existingSecret` holds `OPENDIVING_API_KEY`, `GARMIN_EMAIL` and `GARMIN_PASSWORD`; without
it, set `secrets.*` and the chart creates the Secret. [`charts/values.yaml`](charts/values.yaml)
documents the ingress, persistence and Hodor options, including `hodor.bypassCidrs` for
networks such as a Tailscale tailnet that may skip the password.

Images are published to `ghcr.io/michidk/garmin2opendiving` for amd64 and arm64. Every push
to `main` publishes `latest` and `sha-<short SHA>`; pin a digest in production.

## Contributing

Install [Bun](https://bun.sh), then:

```bash
bun install
bun run dev      # reads the variables above, for example from .env
bun run verify   # Biome, TypeScript, tests and Helm checks
```

Bug reports and feature requests go to the
[issue tracker](https://github.com/michidk/garmin2opendiving/issues); report security
problems privately through a
[security advisory](https://github.com/michidk/garmin2opendiving/security/advisories/new).
Pull requests use Conventional Commit titles and answer the questions in the
[pull request template](.github/PULL_REQUEST_TEMPLATE.md).

## License

[MIT](LICENSE)
