// F-607, FI-54, ADR 0097: serves the pinned metro map runtime from the site's own origin at metro/<pyodide>/<file>.
// A production build fetches the files (failing when it can't, and checking every sha256) and emits them as assets;
// `vite dev` and `vite preview` serve the same files from the cache, as registry-snapshot-site.ts does for /registry/.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import {
  fetchRuntime,
  RUNTIME_CACHE,
  type RuntimePins,
  readRuntimePins,
  runtimeFileName,
} from "./metro-runtime.ts";

const TYPES: Record<string, string> = {
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".zip": "application/zip",
  ".whl": "application/octet-stream",
};

export function metroRuntime(
  env: Record<string, string | undefined>,
  cacheDir: string = env.METRO_RUNTIME_DIR ?? RUNTIME_CACHE,
  pins: RuntimePins = readRuntimePins(),
): Plugin {
  const prefix = (base: string): string =>
    `${base.replace(/\/$/, "")}/metro/${pins.pyodide}/`;
  let base = "/";
  let ready: Promise<string> | undefined;
  const files = (): Promise<string> => {
    ready ??= fetchRuntime(cacheDir, fetch, pins);
    return ready;
  };
  const serve = (server: {
    middlewares: {
      use: (
        fn: (
          req: { url?: string },
          res: {
            setHeader(n: string, v: string): void;
            end(b?: Buffer): void;
            statusCode: number;
          },
          next: () => void,
        ) => void,
      ) => void;
    };
  }): void => {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? "").split("?")[0] ?? "";
      const root = prefix(base);
      if (!path.startsWith(root)) return next();
      const name = path.slice(root.length);
      const asset = pins.assets.find((a) => runtimeFileName(a) === name);
      if (!asset) return next();
      files().then(
        (dir) => {
          const ext = name.slice(name.lastIndexOf("."));
          res.setHeader(
            "content-type",
            TYPES[ext] ?? "application/octet-stream",
          );
          res.end(readFileSync(join(dir, name)));
        },
        () => {
          res.statusCode = 404;
          res.end();
        },
      );
    });
  };
  return {
    name: "nf-builder:metro-runtime",
    configResolved(config) {
      base = config.base;
    },
    configureServer: serve,
    configurePreviewServer: serve,
    async generateBundle() {
      const dir = await files();
      for (const asset of pins.assets)
        this.emitFile({
          type: "asset",
          fileName: `metro/${pins.pyodide}/${runtimeFileName(asset)}`,
          source: readFileSync(join(dir, runtimeFileName(asset))),
        });
    },
  };
}
