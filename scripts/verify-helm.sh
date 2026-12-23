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
