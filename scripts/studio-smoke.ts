// pnpm studio:smoke --image <tag> (F-412, ADRs 0114 and 0115): runs the Studio image against stub GitHub upstreams and
// checks the site, the runtime file, the proxied headers, a clean SIGTERM stop and that the token leaks nowhere (QA-33).
// connect-client cannot start outside Seqera, so the entrypoint is overridden with the start script.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { isMain, REPO_ROOT } from "./check-common.ts";
import { checkDeployedSite } from "./check-site.ts";

export interface StubRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
}
export interface Stub {
  readonly port: number;
  readonly requests: StubRequest[];
  close(): Promise<void>;
}

/** A stand-in for api.github.com or raw.githubusercontent.com: records every request and answers 200. */
export function startStub(_name: "api" | "raw"): Promise<Stub> {
  const requests: StubRequest[] = [];
  const server = createServer((req, res) => {
    requests.push({
      method: req.method ?? "",
      url: req.url ?? "",
      headers: { ...req.headers },
    });
    res.setHeader("Content-Type", "application/json");
    res.end('{"ok":true}');
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "0.0.0.0", () => {
      resolve({
        port: (server.address() as AddressInfo).port,
        requests,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

/** One problem per response that holds the token; the token itself is never part of a message. */
export function tokenLeaks(
  token: string,
  responses: readonly { label: string; text: string }[],
): string[] {
  return responses
    .filter((r) => r.text.includes(token))
    .map((r) => `${r.label} contains the GitHub token`);
}

const header = (
  headers: StubRequest["headers"],
  name: string,
): string | undefined => {
  const value = headers[name];
  return Array.isArray(value) ? value.join(", ") : value;
};

export function proxiedRequestProblems(
  seen: StubRequest | undefined,
  expected: { path: string; token: string | null; host: string },
): string[] {
  if (seen === undefined) return ["no request reached the stub upstream"];
  const problems: string[] = [];
  if (seen.url !== expected.path)
    problems.push(`upstream path is ${seen.url}, expected ${expected.path}`);
  const auth = header(seen.headers, "authorization");
  const want = expected.token === null ? undefined : `Bearer ${expected.token}`;
  if (auth !== want)
    problems.push(
      want === undefined
        ? "the upstream got an Authorization header, expected none"
        : "the upstream Authorization header is missing or not the Studio token",
    );
  if (header(seen.headers, "cookie") !== undefined)
    problems.push("the browser's Cookie header reached the upstream");
  const host = header(seen.headers, "host");
  if (host !== expected.host)
    problems.push(`upstream Host is ${host}, expected ${expected.host}`);
  return problems;
}

/** A refused request must get the expected status and never reach the stub upstream. */
export function refusalProblems(
  status: number,
  expected: number,
  stubRequestsBefore: number,
  stubRequestsAfter: number,
): string[] {
  const problems: string[] = [];
  if (status !== expected)
    problems.push(`status is ${status}, expected ${expected}`);
  if (stubRequestsAfter !== stubRequestsBefore)
    problems.push("the request reached the stub upstream");
  return problems;
}

/** The proxy must not hand out CORS permission: no Access-Control-* response header. */
export function corsHeaderProblems(headerNames: Iterable<string>): string[] {
  return [...headerNames]
    .filter((n) => n.toLowerCase().startsWith("access-control-"))
    .map((n) => `the response carries ${n}`);
}

export function runtimeFileProblems(
  status: number,
  contentType: string | null,
  body: string,
  token: boolean,
): string[] {
  const problems: string[] = [];
  if (status !== 200) problems.push(`runtime file status is ${status}`);
  if (!(contentType ?? "").startsWith("application/json"))
    problems.push(`runtime file content-type is "${contentType}"`);
  try {
    const json = JSON.parse(body) as {
      github?: { proxy?: unknown; token?: unknown };
    };
    if (json.github?.proxy !== "/github/")
      problems.push('runtime file github.proxy is not "/github/"');
    if (json.github?.token !== token)
      problems.push(`runtime file github.token is not ${token}`);
  } catch {
    problems.push("runtime file is not valid JSON");
  }
  return problems;
}

export function smokeArgs(argv: readonly string[]): {
  image: string;
  port: number;
} {
  const args = argv[0] === "--" ? argv.slice(1) : argv;
  let image: string | undefined;
  let port = 18080;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--image") image = args[++i];
    else if (args[i] === "--port") port = Number(args[++i]);
  }
  if (image === undefined || image === "")
    throw new Error("studio:smoke needs --image <tag>");
  if (!Number.isInteger(port) || port <= 0)
    throw new Error("--port must be a positive integer");
  return { image, port };
}

const docker = (...args: string[]) =>
  spawnSync("docker", args, { encoding: "utf8" });

interface Scenario {
  readonly name: string;
  readonly env: readonly string[];
  /** The token the container is given, or null for none. */
  readonly token: string | null;
}

async function runScenario(
  o: { image: string; port: number; log: (m: string) => void },
  s: Scenario,
  first: boolean,
): Promise<string[]> {
  const problems: string[] = [];
  const fail = (m: string) => problems.push(`[${s.name}] ${m}`);
  const api = await startStub("api");
  const raw = await startStub("raw");
  const name = `nf-builder-studio-smoke-${randomBytes(4).toString("hex")}`;
  const site = `http://127.0.0.1:${o.port}/`;
  const responses: { label: string; text: string }[] = [];
  try {
    const run = docker(
      "run",
      "-d",
      "--name",
      name,
      "--entrypoint",
      "/usr/local/bin/nf-builder-studio",
      "-p",
      `${o.port}:8080`,
      "--add-host",
      "host.docker.internal:host-gateway",
      "-e",
      "CONNECT_TOOL_PORT=8080",
      "-e",
      `GITHUB_API_UPSTREAM=http://host.docker.internal:${api.port}`,
      "-e",
      `GITHUB_RAW_UPSTREAM=http://host.docker.internal:${raw.port}`,
      ...s.env.flatMap((e) => ["-e", e]),
      o.image,
    );
    if (run.status !== 0) {
      fail(`docker run failed: ${run.stderr.trim()}`);
      return problems;
    }

    const version = JSON.parse(
      readFileSync(join(REPO_ROOT, "apps/web/dist/version.json"), "utf8"),
    ) as { commit: string };
    const deployed = await checkDeployedSite(site, {
      commit: version.commit,
      context: "studio",
      timeoutMs: 30_000,
      intervalMs: 500,
      log: o.log,
    });
    for (const p of deployed.problems) fail(p);

    const get = async (label: string, path: string, init?: RequestInit) => {
      const response = await fetch(`${site}${path.replace(/^\//, "")}`, init);
      const body = await response.text();
      const headers = [...response.headers].map(([k, v]) => `${k}: ${v}`);
      responses.push({ label, text: `${headers.join("\n")}\n${body}` });
      return { response, body };
    };

    const runtime = await get(
      "GET /nf-builder-runtime.json",
      "/nf-builder-runtime.json",
    );
    for (const p of runtimeFileProblems(
      runtime.response.status,
      runtime.response.headers.get("content-type"),
      runtime.body,
      s.token !== null,
    ))
      fail(p);

    const browser = {
      Authorization: "Bearer browser-token",
      Cookie: "s=1",
      "Sec-Fetch-Site": "same-origin",
    };
    const probes = [
      {
        stub: api,
        route: "/github/api/repos/o/r/contents/a%20b?ref=feat%2Fx",
        path: "/repos/o/r/contents/a%20b?ref=feat%2Fx",
      },
      {
        stub: raw,
        route: "/github/raw/o/r/main/a%20b",
        path: "/o/r/main/a%20b",
      },
    ];
    for (const probe of probes) {
      await get(`GET ${probe.route}`, probe.route, { headers: browser });
      for (const p of proxiedRequestProblems(probe.stub.requests.at(-1), {
        path: probe.path,
        token: s.token,
        host: `host.docker.internal:${probe.stub.port}`,
      }))
        fail(`${probe.route}: ${p}`);
    }

    // QA-33: a request from another site, or with a method the app never uses, is refused before the upstream
    const [probe] = probes;
    if (probe !== undefined) {
      const refused: [string, RequestInit, number][] = [
        ["no Sec-Fetch-Site", { headers: { Cookie: "s=1" } }, 403],
        ["cross-site", { headers: { "Sec-Fetch-Site": "cross-site" } }, 403],
        [
          "DELETE",
          { method: "DELETE", headers: { "Sec-Fetch-Site": "same-origin" } },
          405,
        ],
      ];
      for (const [what, init, status] of refused) {
        const before = probe.stub.requests.length;
        const r = await get(`${what} ${probe.route}`, probe.route, init);
        for (const p of refusalProblems(
          r.response.status,
          status,
          before,
          probe.stub.requests.length,
        ))
          fail(`${what}: ${p}`);
      }
      const ok = await get(`CORS ${probe.route}`, probe.route, {
        headers: { ...browser, Origin: "https://example.com" },
      });
      for (const p of corsHeaderProblems(ok.response.headers.keys()))
        fail(`${probe.route}: ${p}`);
    }

    const other = await get("GET /github/other", "/github/other");
    if (other.response.status !== 404)
      fail(`/github/other status is ${other.response.status}, expected 404`);

    const logs = docker("logs", name);
    responses.push({
      label: "docker logs",
      text: `${logs.stdout}\n${logs.stderr}`,
    });
    if (s.token !== null)
      for (const p of tokenLeaks(s.token, responses)) fail(p);

    if (first) {
      const config = JSON.parse(
        docker("inspect", "--format", "{{json .Config}}", o.image).stdout,
      ) as { Entrypoint?: string[]; Labels?: Record<string, string> };
      if (
        JSON.stringify(config.Entrypoint) !==
        JSON.stringify(["/usr/bin/connect-client", "--entrypoint"])
      )
        fail(`entrypoint is ${JSON.stringify(config.Entrypoint)}`);
      if (config.Labels?.["io.seqera.connect.version"] === undefined)
        fail("the io.seqera.connect.version label is missing");
      const bin = docker(
        "run",
        "--rm",
        "--entrypoint",
        "test",
        o.image,
        "-x",
        "/usr/bin/connect-client",
      );
      if (bin.status !== 0) fail("/usr/bin/connect-client is not executable");
    }

    const started = Date.now();
    docker("stop", "-t", "10", name);
    const elapsed = Date.now() - started;
    const exit = docker("inspect", "--format", "{{.State.ExitCode}}", name);
    if (elapsed >= 10_000 || exit.stdout.trim() === "137")
      fail(
        `SIGTERM stop took ${elapsed} ms with exit code ${exit.stdout.trim()}; the container must stop cleanly within 10 s`,
      );
    return problems;
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    return problems;
  } finally {
    docker("rm", "-f", name);
    await api.close();
    await raw.close();
  }
}

/** Runs the three token scenarios; the problems found, [] for a pass. */
export async function runSmoke(o: {
  image: string;
  port: number;
  log?: (m: string) => void;
}): Promise<string[]> {
  const opts = { image: o.image, port: o.port, log: o.log ?? (() => {}) };
  const token = `ghs_${randomBytes(16).toString("hex")}`;
  const scenarios: Scenario[] = [
    { name: "GITHUB_TOKEN", env: [`GITHUB_TOKEN=${token}`], token },
    { name: "GH_TOKEN", env: [`GH_TOKEN=${token}`], token },
    { name: "no token", env: [], token: null },
  ];
  const problems: string[] = [];
  for (const [i, s] of scenarios.entries())
    problems.push(...(await runScenario(opts, s, i === 0)));
  return problems;
}

if (isMain(import.meta)) {
  let args: { image: string; port: number };
  try {
    args = smokeArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
  const problems = await runSmoke({ ...args, log: console.log });
  if (problems.length > 0) {
    console.error(`studio:smoke: ${problems.length} problem(s)`);
    for (const p of problems) console.error(`- ${p}`);
    process.exit(1);
  }
  console.log("studio:smoke: passed");
}
