// F-727, ADR 0142: serves nf-metro's editor, vendored in vendor/nf-metro-playground/page, at metro/playground/. The build
// emits the folder and `vite dev` serves it from source; `vite preview` serves the built files. To the vendored files it
// adds the QA-30 policy in index.html, runtime.json (the runtime of metro-runtime.json, ADR 0097), host.css and our font.
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import {
  type RuntimePins,
  readRuntimePins,
  runtimeFileName,
} from "./metro-runtime.ts";
import { prependPolicyMeta } from "./security-policy-meta.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGE = join(ROOT, "vendor/nf-metro-playground/page");
const HOST_CSS = join(ROOT, "scripts/metro-playground-host.css");
const TOKENS = join(ROOT, "apps/web/src/tokens.css");
const FONT = join(ROOT, "apps/web/src/fonts/InterVariable.woff2");

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

/**
 * The tokens of tokens.css as `--nfb-*` (the editor has its own `--bg` and `--text`): dark on `:root`, light under
 * `data-theme="light"`, which the editor sets, and the ones that don't depend on the theme.
 */
function tokenBlocks(css: string): string {
  const blocks = [
    ...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g),
  ].map(([, head = "", body = ""]) => ({
    selectors: (head.split(";").at(-1) ?? "").split(",").map((s) => s.trim()),
    body: body.trim().replaceAll("--", "--nfb-"),
  }));
  const block = (
    selector: string,
    wanted: (s: string[]) => boolean,
  ): string => {
    const found = blocks.find((b) => wanted(b.selectors));
    if (!found) throw new Error(`tokens.css: no block for ${selector}`);
    return `${selector} {\n  ${found.body}\n}\n`;
  };
  const has = (s: string[], selector: string): boolean => s.includes(selector);
  return [
    block(":root", (s) => has(s, ':root[data-theme="dark"]')),
    block(
      ':root[data-theme="light"]',
      (s) => has(s, ".theme-light") && !has(s, ".theme-dark"),
    ),
    block(":root", (s) => has(s, ".theme-light") && has(s, ".theme-dark")),
  ].join("");
}

/** Every file of the folder by its path in it. */
function playgroundFiles(
  pins: RuntimePins,
): Map<string, () => string | Buffer> {
  const files = new Map<string, () => string | Buffer>();
  for (const entry of readdirSync(PAGE, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(relative(PAGE, path).split(sep).join("/"), () =>
      readFileSync(path),
    );
  }
  files.set("index.html", () =>
    prependPolicyMeta(readFileSync(join(PAGE, "index.html"), "utf8")),
  );
  // the URLs are relative to worker.js, beside which the folder of metroRuntime() sits
  const folder = `../${pins.pyodide}/`;
  files.set("runtime.json", () =>
    JSON.stringify({
      pyodide: folder,
      wheels: pins.assets
        .filter((a) => a.path.startsWith("wheels/"))
        .map((a) => `${folder}${runtimeFileName(a)}`),
    }),
  );
  files.set(
    "host.css",
    () =>
      `${readFileSync(HOST_CSS, "utf8")}\n${tokenBlocks(readFileSync(TOKENS, "utf8"))}`,
  );
  files.set("InterVariable.woff2", () => readFileSync(FONT));
  return files;
}

export function metroPlayground(pins: RuntimePins = readRuntimePins()): Plugin {
  let base = "/";
  return {
    name: "nf-builder:metro-playground",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      const files = playgroundFiles(pins);
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0] ?? "";
        const root = `${base.replace(/\/$/, "")}/metro/playground/`;
        if (!path.startsWith(root)) return next();
        const name = path.slice(root.length);
        const read = files.get(name);
        if (!read) return next();
        res.setHeader(
          "content-type",
          TYPES[extname(name)] ?? "application/octet-stream",
        );
        res.end(read());
      });
    },
    generateBundle() {
      for (const [name, read] of playgroundFiles(pins))
        this.emitFile({
          type: "asset",
          fileName: `metro/playground/${name}`,
          source: read(),
        });
    },
  };
}
