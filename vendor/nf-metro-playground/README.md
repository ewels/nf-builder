# nf-metro's playground as an embeddable page

Vendored from [seqeralabs/nf-metro](https://github.com/seqeralabs/nf-metro), branch `claude/eager-volta-kf99dx`, commit `dbd0c98109b7843dfcd15d266bef5f4dab3476c5` (MIT). The commit isn't in an nf-metro release. Don't edit these files (ADR 0142).

- `page/`: the output of `node website/scripts/build-embed.mjs page`. It includes CodeMirror 5.65.16 (MIT) in `page/vendor/`. The messages it exchanges are in the header of `page/embed.js`.
- `nf_metro-3.3.0-py3-none-any.whl`: `uv build --wheel` at the same commit. Its version is that of the last release, but it isn't that release.

The build adds `runtime.json`, `host.css` and the security policy (`scripts/metro-runtime-site.ts`).

To update, run both commands at the new commit, replace the files, and update this README and the wheel's hash in `scripts/metro-runtime.json`.
