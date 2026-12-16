# nf-builder in Seqera Studios

This folder builds a container image that serves nf-builder inside a Seqera Studio and lets the app push to GitHub with the Studio user's own token (ADRs 0115 and 0116). The image is `ghcr.io/ewels/nf-builder-studio`.

## What is in the image

- Seqera's `connect-client`, installed as the entrypoint a custom Studio environment needs.
- Caddy, listening on `$CONNECT_TOOL_PORT`. It serves the built app at `/`, answers `/nf-builder-runtime.json` and proxies `/github/api/*` to `https://api.github.com` and `/github/raw/*` to `https://raw.githubusercontent.com`.
- `start.sh`, which reads `GH_TOKEN` or `GITHUB_TOKEN` (`GH_TOKEN` first, as Git does) and hands it to Caddy through the environment.

The token never reaches the browser. Caddy removes any `Authorization` header and cookies from the browser's request, adds `Authorization: Bearer <token>` on the way to GitHub, and removes `Set-Cookie` from the response. Caddy writes no access log. The proxy answers 403 unless the request has `Sec-Fetch-Site: same-origin`, so another site's page cannot use the token, answers 405 for methods other than GET, HEAD, POST and PATCH, and removes `Access-Control-*` headers from GitHub's responses.

## Set up the Studio

Seqera requires, in the workspace: the Maintain role or above, Data Explorer enabled, and Git credentials configured for github.com (Seqera's prerequisites for importing a Studio from a Git repository).

### Add your GitHub token (optional)

1. In the user menu, open Secrets and add a user secret named `GITHUB_TOKEN` (or `GH_TOKEN`; `start.sh` takes `GH_TOKEN` first, as Git does).
2. Use a fine-grained personal access token with Contents and Workflows: Read and write on the repositories you sync (nf-builder projects publish docs through `.github/workflows/`). To create new repositories from nf-builder, also give it Repository creation: Read and write.

Seqera passes a user secret to a Studio session as an environment variable only when all of these hold: the workspace belongs to an organisation and you are a participant in it, the Studio is private and you created and started it, and the compute environment is AWS Batch, AWS Cloud, Seqera Compute or Google Cloud. Seqera notes that user secrets in Studio sessions are not yet available in every workspace.

Without the secret the app still works, but it behaves as on GitHub Pages: you paste a token into the account dialog, and it goes straight from the browser to GitHub.

### Add the Studio

1. Go to Studios, then Add Studio, then Import from a Git repository.
2. Enter the repository `https://github.com/ewels/nf-builder` and keep the default branch. Seqera reads `.seqera/studio-config.yaml`, which prefills the image and makes the Studio private.
3. Pick the compute environment, then Add and start.

The image `ghcr.io/ewels/nf-builder-studio:latest` can also be used directly as a custom container image.

The package is public, so Seqera Platform pulls it without registry credentials.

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
