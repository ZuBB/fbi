#!/bin/sh

set -eu

image_tag="$(git describe --tags --exact-match 2>/dev/null || git rev-parse --short HEAD)"

FBI_IMAGE_TAG="$image_tag" exec docker compose \
  -f compose.base.yaml \
  -f compose.prod.yaml \
  "$@"
