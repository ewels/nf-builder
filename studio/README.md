# nf-builder in Seqera Studios

This folder builds a container image that serves nf-builder inside a Seqera Studio and lets the app push to GitHub with the Studio user's own token (ADRs 0114 and 0115). The image is `ghcr.io/ewels/nf-builder-studio`.

## What is in the image

- Seqera's `connect-client`, installed as the entrypoint a custom Studio environment needs.
- Caddy, listening on `$CONNECT_TOOL_PORT`. It serves the built app at `/`, answers `/nf-builder-runtime.json` and proxies `/github/api/*` to `https://api.github.com` and `/github/raw/*` to `https://raw.githubusercontent.com`.
- `start.sh`, which reads `GITHUB_TOKEN` (or `GH_TOKEN`) and hands it to Caddy through the environment.

The token never reaches the browser. Caddy removes any `Authorization` header and cookies from the browser's request, adds `Authorization: Bearer <token>` on the way to GitHub, and removes `Set-Cookie` from the response. Caddy writes no access log. The proxy answers 403 unless the request has `Sec-Fetch-Site: same-origin`, so another site's page cannot use the token, answers 405 for methods other than GET, HEAD, POST and PATCH, and removes `Access-Control-*` headers from GitHub's responses.

## Add the image to Seqera Platform

1. Make the GHCR package `nf-builder-studio` public, so Seqera Platform can pull it without credentials.
2. In Seqera Platform, add a Studio from a custom container image and enter `ghcr.io/ewels/nf-builder-studio:latest`.
3. Add a user secret named `GITHUB_TOKEN` and attach it to the Studio. Use a fine-grained personal access token with Contents: read and write on the repositories you want to push to. Add Workflows if you push `.github/workflows/` files.

Without the secret the app still works, but it behaves as on GitHub Pages: you paste a token into the account dialog, and it goes straight from the browser to GitHub.

## What "Using this Studio's GitHub token" means

When the Studio has a token, the account dialog shows "Using this Studio's GitHub token" and has no field. Imports and pushes go through the same-origin `/github/` proxy, and any token you pasted or remembered is not used.

## Projects and backups

Projects live in the browser's storage for the Studio's address. A new Studio session may have a different address, so push your work to GitHub or export a backup before you stop the Studio.

## Build and test locally

The image build is offline apart from pulling the base images. Build the site for the root base path first, then the image:

```sh
BASE_PATH=/ SITE_CONTEXT=studio pnpm build
docker build -f studio/Dockerfile -t nf-builder-studio .
pnpm studio:smoke --image nf-builder-studio
```

`pnpm studio:smoke` runs the container with the entrypoint replaced by `start.sh` (connect-client only starts inside Seqera) and stub upstreams in place of GitHub. It checks the site, the runtime file, the headers the upstream receives, the 404 for other `/github/` paths, a clean `SIGTERM` stop, and that no response or log contains the token. The CI workflow `Studio image` runs the same steps and, on `main`, pushes the image.

`GITHUB_API_UPSTREAM` and `GITHUB_RAW_UPSTREAM` override the two upstreams. They exist only for the smoke test; do not set them in a Studio.

## Not checked in CI

A real Studio is the only place to confirm that secrets arrive as environment variables, that `connect-client` starts `start.sh`, how session cookies behave, and that the session sits at the root of its own host. These checks are listed as maintainer tasks.
