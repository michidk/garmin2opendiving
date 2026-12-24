#!/usr/bin/env bash
set -euo pipefail

values=(
  --set config.opendivingUrl=https://opendiving.example.com
  --set secrets.opendivingApiKey=odk_test
  --set secrets.garminEmail=diver@example.com
  --set secrets.garminPassword=secret
  --set hodor.password=test-password
)

helm lint charts "${values[@]}"
helm template garmin2opendiving charts "${values[@]}" >/dev/null
helm template garmin2opendiving charts "${values[@]}" --set existingSecret=g2o --set hodor.existingSecret=g2o-hodor --set ingress.enabled=true --set persistence.fixOwnership=true >/dev/null

# Every image must be a valid reference: a digest-only tag must not render as "repo:@sha256:...".
for tag in "" 0.1.0 "0.1.0@sha256:$(printf '0%.0s' {1..64})" "@sha256:$(printf '0%.0s' {1..64})"; do
  images=$(helm template garmin2opendiving charts "${values[@]}" --set persistence.fixOwnership=true --set-string image.tag="$tag" | sed -n 's/^ *image: "\(.*\)"$/\1/p')
  if grep -Eqv '^[a-z0-9./-]+(:[A-Za-z0-9._-]+)?(@sha256:[0-9a-f]{64})?$' <<<"$images"; then
    echo "invalid image reference for tag '$tag':" >&2
    echo "$images" >&2
    exit 1
  fi
done
