#!/bin/sh

set -eu

exec docker compose \
  -f compose.base.yaml \
  -f compose.yaml \
  "$@"
