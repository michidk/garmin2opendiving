# garmin2opendiving agent guide

A small Bun service that copies new dives from Garmin Connect into OpenDiving on a schedule
and shows its state on a server-rendered status page behind Hodor. `README.md` is the
user-facing document; keep configuration and deployment notes there.

## Code

- `src/garmin.ts` talks to Garmin Connect through the patched `garmin-connect-2fa`
  (`patches/`). Renovate skips that package; rebase the patch by hand when upgrading it.
- `src/opendiving.ts` uploads through `POST /api/v1/imports?apply=true` with an
  `Idempotency-Key`. `src/sync.ts` batches uploads and owns every state change; keep sync
  and MFA submissions serialized through its queue.
- `src/store.ts` writes `state.json` atomically with mode 0600. It holds the Garmin session
  and the activities already sent; never log or commit it.
- A dive is marked synced only after OpenDiving accepted its batch. A failed batch must be
  retried on the next run, never skipped.

## Commands

```bash
bun install --frozen-lockfile
bun run verify   # Biome, TypeScript, tests, Helm lint
```

Image or runtime changes also need a Docker build and `bash scripts/smoke-image.sh <image>`.
Chart changes must pass `bun run check:helm`. Pull request bodies answer
`.github/PULL_REQUEST_TEMPLATE.md`.
