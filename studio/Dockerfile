# Seqera Studios image (F-412, ADRs 0115 and 0116). Build from the repository root after `BASE_PATH=/ pnpm build`:
#   docker build -f studio/Dockerfile -t nf-builder-studio .
# Every base is a literal tag plus its index digest, so Renovate can bump them.
FROM public.cr.seqera.io/platform/connect-client:0.16.0@sha256:d444c6b5d8d3b72c5cdc2827ca2af6aef840722b1363922b63f6997afd973f93 AS connect
FROM caddy:2.11.9@sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7 AS caddy
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# The connect-client image holds only the binary, so it is copied into this distro base.
COPY --from=connect /usr/bin/connect-client /usr/bin/connect-client
RUN /usr/bin/connect-client --install

COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY studio/Caddyfile /etc/caddy/Caddyfile
COPY --chmod=0755 studio/start.sh /usr/local/bin/nf-builder-studio
COPY apps/web/dist /srv/nf-builder

# Caddy keeps state under XDG directories; /tmp is writable wherever the container runs.
ENV XDG_DATA_HOME=/tmp/caddy/data XDG_CONFIG_HOME=/tmp/caddy/config

LABEL io.seqera.connect.version="0.16.0" \
      org.opencontainers.image.source="https://github.com/ewels/nf-builder"

ENTRYPOINT ["/usr/bin/connect-client", "--entrypoint"]
CMD ["/usr/local/bin/nf-builder-studio"]
