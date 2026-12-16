#!/bin/sh
# Entry command of the nf-builder Studio image (F-412, ADRs 0114 and 0115). Seqera's connect-client starts it with
# CONNECT_TOOL_PORT set. It hands the user's GitHub token to Caddy through the environment (Caddy puts it on upstream
# requests, the browser never sees it) and execs Caddy so that Caddy receives SIGTERM. It never prints the token and never traces its commands.
set -eu

if [ -z "${CONNECT_TOOL_PORT:-}" ]; then
  echo "nf-builder-studio: CONNECT_TOOL_PORT is not set" >&2
  exit 1
fi

token=${GH_TOKEN:-${GITHUB_TOKEN:-}}
token=$(printf '%s' "$token" | tr -d ' \r\n')

if [ -n "$token" ]; then
  has_token=true
else
  has_token=false
fi

NF_BUILDER_GITHUB_TOKEN=$token
NF_BUILDER_RUNTIME_JSON="{\"github\":{\"proxy\":\"/github/\",\"token\":$has_token}}"
export NF_BUILDER_GITHUB_TOKEN NF_BUILDER_RUNTIME_JSON

exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
