# 0116. Studio image details: build in CI, a default runtime file, and the Studio mode only with a token

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

Planning F-412 against ADR 0115 found points the ADR leaves open or gets wrong:

- the connect-client image (`public.cr.seqera.io/platform/connect-client:0.16.0`) is built from scratch and holds only `/usr/bin/connect-client`, so it cannot be the final stage;
- building the app inside the Dockerfile needs Node, pnpm and the 17 MB metro runtime download (ADR 0097), which CI already caches;
- a 404 for `nf-builder-runtime.json` on GitHub Pages is logged by Chromium as a console error, which every QA-30 "no console error" end-to-end test would catch;
- ADR 0115 gives a `token: false` flag but no behaviour;
- Seqera's connect proxy probably authenticates requests with session cookies, which the GitHub client currently omits (`credentials: "omit"`);
- Caddy's GitHub release downloads are not reachable from the agent sandbox, while the official `caddy` image is.

## Decision

1. **Build in CI.** The `studio-image` workflow runs `pnpm build` with `BASE_PATH=/` and `pnpm check:site`, then `docker build -f studio/Dockerfile .` copies `apps/web/dist` into the image; the Dockerfile has no Node or network build step. It also checks out the registry snapshot as `pages.yml` does, so the Studio palette has the registry. This amends ADR 0115 point 1.
2. **Image.** Final stage `debian:trixie-slim` pinned by digest, with `ca-certificates`; connect-client copied from `connect-client:0.16.0@sha256:…` and installed with `--install`; Caddy copied from the official `caddy:2.11.9@sha256:…` image (version and digest, so Renovate can bump it); `LABEL io.seqera.connect.version="0.16.0"`; no `USER` line until a Studio confirms non-root works; amd64 only. A small POSIX `studio/start.sh` reads `GH_TOKEN` (else `GITHUB_TOKEN`; Git's own precedence when both are saved), exports it and the runtime JSON to Caddy through environment variables, and `exec`s Caddy so it receives `SIGTERM`. It never prints the token.
3. **Upstreams.** The Caddyfile's upstreams default to `https://api.github.com` and `https://raw.githubusercontent.com` and can be overridden by `GITHUB_API_UPSTREAM` and `GITHUB_RAW_UPSTREAM`, used only by the container smoke test. The proxies also strip `Cookie` before forwarding and `Set-Cookie` on the way back. No access log.
4. **Default runtime file.** Every build emits `nf-builder-runtime.json` containing `{}`, so Pages answers 200 and the app sees "no Studio". In the image Caddy answers the path itself. This amends ADR 0115 point 3's "it does not exist (404)".
5. **Studio mode only with a token.** With `{"github": {"proxy": "/github/", "token": true}}` the app uses the same-origin proxy, sends no token, uses `credentials: "same-origin"` (Caddy strips the cookies), and the account dialog says "Using this Studio's GitHub token". With `token: false` the app behaves as on Pages (direct to GitHub, pasted token), and the account dialog adds a hint to add a `GITHUB_TOKEN` user secret to the Studio.
6. **Smoke test.** `pnpm studio:smoke --image <tag>` (`scripts/studio-smoke.ts`) runs the container with its entrypoint overridden to the start script (connect-client cannot start outside Seqera), against local stub upstreams, and checks the site, the runtime file, the proxied header, 404 for other `/github/` paths, a clean `SIGTERM` stop, and that no response or log holds the token. The workflow is a merge gate on the PRs it runs on; its path filter includes `.seqera/`.
7. **Maintainer checks.** Making the GHCR package public, and a real Studio check (secrets as environment variables, connect-client starting the command, cookies, the session at the root of its host) are listed under Blockers with an issue labelled `maintainer`.

## Consequences

- The image build is fast and offline apart from base image pulls; a local `docker build` needs `BASE_PATH=/ pnpm build` first (`studio/README.md`).
- The runtime file is now part of every build; `pnpm check:site` checks it says "no Studio".
- What only a real Studio can show stays unverified until the maintainer checks it.

## Alternatives

- Build in the Dockerfile: needs the toolchain and the metro download in the image build.
- Filter the 404 console message in end-to-end tests: weakens QA-30's check.
- A pasted token in Studio mode with `token: false` routed through the proxy: two token paths for one mode.
- Release tarball for Caddy with `sha256sum -c`: not reachable here, and Renovate can't bump it.
