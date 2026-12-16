# 0115. Ship a Seqera Studios image that serves the app and proxies GitHub with the Studio's token

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

The maintainer wants nf-builder to run in Seqera Studios and to push to GitHub there with the user's own credentials, which a private Studio session receives as an environment variable named after each of the user's secrets (for example `GITHUB_TOKEN`), when the Studio is private, created and started by that user, in an organisation workspace, on AWS Batch, AWS Cloud, Seqera Compute or Google Cloud, with connect-client 0.16 or later ([user secrets in Studio sessions](https://docs.seqera.io/platform-cloud/secrets/overview#use-user-secrets-in-studio-sessions)). A browser page cannot read the container's environment, so something in the container must use the token.

A custom Studio image starts from `public.cr.seqera.io/platform/connect-client`, runs `/usr/bin/connect-client --install`, uses `ENTRYPOINT ["/usr/bin/connect-client", "--entrypoint"]`, carries the `io.seqera.connect.version` label, listens on `$CONNECT_TOOL_PORT` and handles `SIGTERM` ([custom Studio environments](https://docs.seqera.io/platform-cloud/studios/custom-envs)). The maintainer chose, on 2026-12-16, a same-origin proxy so the token never reaches the browser.

## Decision

1. **Image.** `studio/Dockerfile` builds the app with `BASE_PATH=/` and copies `apps/web/dist` into an image based on the connect-client image, as the Seqera docs describe, with Caddy (a single static binary, pinned by version and checksum) as the server. No code of ours runs server-side.
2. **Caddy** (`studio/Caddyfile`), listening on `$CONNECT_TOOL_PORT`:
   - serves the built app at `/`;
   - proxies `/github/api/*` to `https://api.github.com/*` and `/github/raw/*` to `https://raw.githubusercontent.com/*`, setting `Authorization: Bearer {env.GITHUB_TOKEN}` (or `GH_TOKEN`) on the upstream request and removing any `Authorization` the browser sent; responses pass through without the header;
   - serves `/nf-builder-runtime.json`: `{"github": {"proxy": "/github/", "token": true}}`, or `"token": false` when no token variable is set.
3. **Runtime detection.** At start the app fetches `./nf-builder-runtime.json` from its own origin. On GitHub Pages it does not exist (404) and the app behaves as before. When it names a proxy, the GitHub client uses the same-origin base URLs and sends no token, and the account dialog shows "Using this Studio's GitHub token" (ADR 0114 point 6). Same-origin calls are already allowed by ADR 0002 and the CSP's `'self'`; the allow-list does not change.
4. **Publishing.** A new workflow `studio-image.yml` builds the image on pull requests that touch `studio/` or the app, runs a container smoke test (the app loads, the runtime file is served, the proxy adds the header against a stub upstream, and the token never appears in a response), and on `main` pushes `ghcr.io/ewels/nf-builder-studio` tagged with the commit and `latest`. This is an edit to `.github/workflows/`. The image workflow is not a merge gate for unrelated PRs (path filter).
5. **Add the Studio from this repository.** `.seqera/studio-config.yaml` lets a workspace add the Studio with Add Studio > Import from a Git repository ([add a Studio from a Git repository](https://docs.seqera.io/platform-cloud/studios/add-studio-git-repo)). It sets only what the app needs: the required `schemaVersion`, `kind` and `session.template` (`kind: registry`, the published image `ghcr.io/ewels/nf-builder-studio:latest`), and `management.isPrivate: true`, because user secrets reach private Studios only. No name, compute, lifespan, environment variables or dependencies. The `dockerfile` template kind is not used: Seqera builds it with `.seqera/` as the build context (5 MB a file, 10 MB in all), and the built app is about 26 MB. The image works as a custom container too.
6. **Docs.** `studio/README.md` lists the workspace prerequisites, how to add a `GITHUB_TOKEN` (or `GH_TOKEN`) user secret and the conditions for it to reach the session, and how to import the Studio from this repository.

## Consequences

- The Studio session is already authenticated by Seqera's connect proxy, so only the session's user reaches the GitHub proxy; the proxy still forwards only to the two GitHub hosts.
- User secrets arrive only under the documented conditions (private, own session, supported compute); elsewhere the app works as on Pages with a pasted token. That they are set before connect-client starts our command is checked once in a real Studio (noted under Blockers).
- The GHCR package must stay public for the `registry` template to pull it.
- A second deployment target to keep working: the smoke test covers the parts that differ.

## Alternatives

- Hand the token to the page from a config endpoint: simpler, but the token sits in page memory and devtools.
- A Node server: more code to maintain than a Caddyfile for the same job.
- Build the image outside this repository: the app and image would drift.
