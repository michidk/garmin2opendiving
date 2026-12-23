## What changes

<!-- Behavior change from the operator's point of view: what syncs, what the status page shows, what the chart deploys. -->

## Why

<!-- Link the issue or describe the problem. -->

## Sync safety

<!-- Can this upload a dive twice, skip one for good, or lose the Garmin session or the list
     of synced activities in state.json? Write "none" if sync behavior is untouched. -->

## Security implications

<!-- Credentials, the Garmin session, the OpenDiving API key, Hodor or the status page's POST
     endpoints. Write "none" if not applicable. -->

## Checks performed

- [ ] `bun run verify`
- [ ] Docker build and `bash scripts/smoke-image.sh <image>` (when the image or runtime changed)
- [ ] `bash scripts/verify-helm.sh` renders the intended change (when the chart changed)
