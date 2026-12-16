import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { ALLOWED_ORIGINS } from "../scripts/allow-list.ts";
import { REPO_ROOT } from "../scripts/check-common.ts";

const START = join(REPO_ROOT, "studio/start.sh");

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
  /** What the fake caddy saw; null when it never ran. */
  caddy: { argv: string[]; token: string; runtime: string } | null;
}

/** Runs `sh studio/start.sh` with a fake `caddy` first on PATH that records its argv and the NF_BUILDER_* variables. */
function runStart(env: Record<string, string>): Run {
  const dir = mkdtempSync(join(tmpdir(), "studio-start-"));
  dirs.push(dir);
  const out = join(dir, "seen.json");
  const fake = join(dir, "caddy");
  writeFileSync(
    fake,
    `#!/bin/sh
node -e 'require("node:fs").writeFileSync(process.argv[1], JSON.stringify({argv: process.argv.slice(2), token: process.env.NF_BUILDER_GITHUB_TOKEN ?? "<unset>", runtime: process.env.NF_BUILDER_RUNTIME_JSON ?? "<unset>"}))' "${out}" "$@"
`,
  );
  chmodSync(fake, 0o755);
  const result = spawnSync("sh", [START], {
    encoding: "utf8",
    env: { PATH: `${dir}:${process.env.PATH ?? ""}`, ...env },
  });
  let caddy: Run["caddy"] = null;
  try {
    caddy = JSON.parse(readFileSync(out, "utf8"));
  } catch {
    // never ran
  }
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    caddy,
  };
}

describe("studio/start.sh", () => {
  it("F-412 IO-19: start.sh exports token true and the GITHUB_TOKEN value, then execs caddy run with /etc/caddy/Caddyfile", () => {
    const run = runStart({ CONNECT_TOOL_PORT: "8080", GITHUB_TOKEN: "tok-1" });
    expect(run.status).toBe(0);
    expect(run.caddy?.argv).toEqual([
      "run",
      "--config",
      "/etc/caddy/Caddyfile",
      "--adapter",
      "caddyfile",
    ]);
    expect(run.caddy?.token).toBe("tok-1");
    expect(JSON.parse(run.caddy?.runtime ?? "")).toEqual({
      github: { proxy: "/github/", token: true },
    });
  });

  it("F-412 IO-19: start.sh takes GH_TOKEN first, falls back to GITHUB_TOKEN, as Git does", () => {
    const fallback = runStart({
      CONNECT_TOOL_PORT: "8080",
      GITHUB_TOKEN: "gh-1",
    });
    expect(fallback.caddy?.token).toBe("gh-1");
    expect(fallback.caddy?.runtime).toContain('"token":true');
    const both = runStart({
      CONNECT_TOOL_PORT: "8080",
      GITHUB_TOKEN: "first",
      GH_TOKEN: "second",
    });
    expect(both.caddy?.token).toBe("second");
  });

  it('F-412 IO-19: with neither variable start.sh writes "token":false and an empty NF_BUILDER_GITHUB_TOKEN', () => {
    const run = runStart({ CONNECT_TOOL_PORT: "8080" });
    expect(run.status).toBe(0);
    expect(run.caddy?.token).toBe("");
    expect(JSON.parse(run.caddy?.runtime ?? "")).toEqual({
      github: { proxy: "/github/", token: false },
    });
  });

  it("F-412: start.sh strips a trailing newline from the token", () => {
    const run = runStart({
      CONNECT_TOOL_PORT: "8080",
      GITHUB_TOKEN: "tok-2\r\n",
    });
    expect(run.caddy?.token).toBe("tok-2");
  });

  it("F-412: start.sh fails with a message when CONNECT_TOOL_PORT is unset", () => {
    const run = runStart({ GITHUB_TOKEN: "tok-3" });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("CONNECT_TOOL_PORT");
    expect(run.caddy).toBeNull();
  });

  it("F-412 QA-33: start.sh's stdout and stderr never contain the token, and it has no set -x", () => {
    const secret = "ghp_secretvalue123";
    const run = runStart({ CONNECT_TOOL_PORT: "8080", GITHUB_TOKEN: secret });
    expect(run.stdout + run.stderr).not.toContain(secret);
    const failed = runStart({ GITHUB_TOKEN: secret });
    expect(failed.stdout + failed.stderr).not.toContain(secret);
    expect(readFileSync(START, "utf8")).not.toMatch(/set\s+-\w*x/);
  });
});

const read = (file: string): string =>
  readFileSync(join(REPO_ROOT, file), "utf8");

describe("studio/Caddyfile", () => {
  const caddyfile = read("studio/Caddyfile");

  it("F-412 ADR-0115 ADR-0002: the Caddyfile turns admin off, listens on {$CONNECT_TOOL_PORT}, and its upstream defaults are exactly the API and raw origins in scripts/allow-list.ts", () => {
    expect(caddyfile).toMatch(/^\s*admin off$/m);
    expect(caddyfile).toMatch(/^http:\/\/:\{\$CONNECT_TOOL_PORT\} \{$/m);
    const defaults = [
      ...caddyfile.matchAll(/\{\$GITHUB_(?:API|RAW)_UPSTREAM:([^}]+)\}/g),
    ].map((m) => m[1]);
    expect(defaults).toEqual([
      "https://api.github.com",
      "https://raw.githubusercontent.com",
    ]);
    for (const origin of defaults) expect(ALLOWED_ORIGINS).toContain(origin);
    expect(caddyfile).toContain("handle_path /github/api/*");
    expect(caddyfile).toContain("handle_path /github/raw/*");
  });

  it("F-412 IO-15 QA-33: both GitHub proxies remove Authorization and Cookie before setting Bearer {env.NF_BUILDER_GITHUB_TOKEN}, set Host {upstream_hostport}, and the Caddyfile has no log directive", () => {
    const snippet = caddyfile.split(/^\(github_proxy\) \{$/m)[1] ?? "";
    expect(snippet).not.toBe("");
    const at = (needle: string | RegExp): number => {
      const i =
        typeof needle === "string"
          ? snippet.indexOf(needle)
          : snippet.search(needle);
      expect(i, String(needle)).toBeGreaterThanOrEqual(0);
      return i;
    };
    const order = [
      at("request_header -Authorization"),
      at("request_header -Cookie"),
      at(
        /request_header @token Authorization "Bearer \{env\.NF_BUILDER_GITHUB_TOKEN\}"/,
      ),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // without route Caddy sorts the matched request_header first and the delete then removes the token (CI run 49691283881)
    expect(snippet.indexOf("route {")).toBeGreaterThanOrEqual(0);
    expect(snippet.indexOf("route {")).toBeLessThan(order[0] ?? -1);
    expect(snippet).toContain("header_up Host {upstream_hostport}");
    expect(snippet).toContain("header_down -Set-Cookie");
    expect(snippet).toContain("header_down -Authorization");
    // both routes use the snippet, so both proxies get the same treatment
    expect(caddyfile.match(/import github_proxy /g)).toHaveLength(2);
    expect(caddyfile).not.toMatch(/^\s*log\b/m);
  });

  it("F-412 QA-33 ADR-0116: the proxy answers 403 unless Sec-Fetch-Site is same-origin, 405 unless the method is GET, HEAD, POST or PATCH, both before any request_header, and strips Access-Control-* from responses", () => {
    const snippet = caddyfile.split(/^\(github_proxy\) \{$/m)[1] ?? "";
    const at = (needle: string): number => {
      const i = snippet.indexOf(needle);
      expect(i, needle).toBeGreaterThanOrEqual(0);
      return i;
    };
    const xsite = at("@xsite not header Sec-Fetch-Site same-origin");
    const respondXsite = at("respond @xsite 403");
    const bad = at("@badmethod not method GET HEAD POST PATCH");
    const respondBad = at("respond @badmethod 405");
    const firstRequestHeader = at("request_header -Authorization");
    const order = [xsite, respondXsite, bad, respondBad];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(respondBad).toBeLessThan(firstRequestHeader);
    expect(snippet.indexOf("route {")).toBeLessThan(xsite);
    expect(snippet).toContain("header_down -Access-Control-*");
  });

  it("F-412 IO-19: /nf-builder-runtime.json is answered from NF_BUILDER_RUNTIME_JSON as application/json with no-store, and other /github/ paths get 404", () => {
    const runtime =
      caddyfile
        .split(/handle \/nf-builder-runtime\.json \{/)[1]
        ?.split(/^\t\}$/m)[0] ?? "";
    expect(runtime).toContain("header Content-Type application/json");
    expect(runtime).toContain("header Cache-Control no-store");
    expect(runtime).toContain('respond "{env.NF_BUILDER_RUNTIME_JSON}" 200');
    expect(caddyfile).toMatch(/handle \/github\/\* \{\s*respond 404\s*\}/);
    expect(caddyfile).toContain("root * /srv/nf-builder");
    expect(caddyfile).toContain("file_server");
  });
});

describe("studio/Dockerfile", () => {
  const dockerfile = read("studio/Dockerfile");
  const instructions = dockerfile
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.startsWith("#"));

  it('F-412 ADR-0115: the Dockerfile copies connect-client from public.cr.seqera.io/platform/connect-client:<x.y.z>@sha256:<64 hex>, runs /usr/bin/connect-client --install, sets LABEL io.seqera.connect.version to the same version, and has ENTRYPOINT ["/usr/bin/connect-client","--entrypoint"] and CMD the start script', () => {
    const from = dockerfile.match(
      /^FROM public\.cr\.seqera\.io\/platform\/connect-client:(\d+\.\d+\.\d+)@sha256:[0-9a-f]{64} AS connect$/m,
    );
    expect(from).not.toBeNull();
    const version = from?.[1] ?? "";
    expect(dockerfile).toContain(
      "COPY --from=connect /usr/bin/connect-client /usr/bin/connect-client",
    );
    expect(dockerfile).toMatch(/^RUN \/usr\/bin\/connect-client --install$/m);
    expect(dockerfile).toContain(`io.seqera.connect.version="${version}"`);
    expect(dockerfile).toMatch(
      /^ENTRYPOINT \["\/usr\/bin\/connect-client", "--entrypoint"\]$/m,
    );
    expect(dockerfile).toMatch(
      /^CMD \["\/usr\/local\/bin\/nf-builder-studio"\]$/m,
    );
    expect(dockerfile).toContain(
      "studio/start.sh /usr/local/bin/nf-builder-studio",
    );
  });

  it("F-412 ADR-0115: Caddy and the base image are pinned by version tag and sha256 digest; the Dockerfile copies apps/web/dist and runs no pnpm or network build step", () => {
    expect(dockerfile).toMatch(
      /^FROM caddy:\d+\.\d+\.\d+@sha256:[0-9a-f]{64} AS caddy$/m,
    );
    expect(dockerfile).toMatch(
      /^FROM debian:trixie-slim@sha256:[0-9a-f]{64}$/m,
    );
    for (const from of dockerfile.match(/^FROM .*$/gm) ?? [])
      expect(from, from).toMatch(/:[\w.-]+@sha256:[0-9a-f]{64}/);
    expect(dockerfile).toContain("COPY apps/web/dist /srv/nf-builder");
    expect(dockerfile).toContain(
      "COPY --from=caddy /usr/bin/caddy /usr/bin/caddy",
    );
    expect(dockerfile).toContain("COPY studio/Caddyfile /etc/caddy/Caddyfile");
    for (const line of instructions)
      expect(line, line).not.toMatch(/\b(pnpm|npm|node|corepack|curl|wget)\b/);
  });

  it("F-412: Dockerfile.dockerignore excludes everything except apps/web/dist and the two studio files", () => {
    const lines = read("studio/Dockerfile.dockerignore")
      .split("\n")
      .filter((l) => l.trim() !== "" && !l.startsWith("#"));
    expect(lines).toEqual([
      "*",
      "!apps/web/dist",
      "!studio/Caddyfile",
      "!studio/start.sh",
    ]);
  });
});

describe(".seqera/studio-config.yaml", () => {
  it("F-412 IO-19 ADR-0115: imports the published image as a private Studio and configures nothing else", () => {
    const config = parse(read(".seqera/studio-config.yaml")) as {
      schemaVersion: string;
      kind: string;
      session: {
        template: { kind: string; registry: string };
        management: Record<string, unknown>;
      };
    };
    const workflow = parse(read(".github/workflows/studio-image.yml")) as {
      env: { IMAGE: string };
    };
    expect(config.schemaVersion).toBe("0.0.1");
    expect(config.kind).toBe("studio-config");
    expect(config.session.template.kind).toBe("registry");
    expect(config.session.template.registry).toBe(
      `${workflow.env.IMAGE}:latest`,
    );
    expect(config.session.management.isPrivate).toBe(true);
    expect(Object.keys(config.session).sort()).toEqual([
      "management",
      "template",
    ]);
    expect(Object.keys(config.session.management)).toEqual(["isPrivate"]);
    expect(Object.keys(config.session.template).sort()).toEqual([
      "kind",
      "registry",
    ]);
  });
});
