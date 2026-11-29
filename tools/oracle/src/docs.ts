// The docs check (F-311, ADR 0072): `nf-docs generate` on a case, then every description it reports must be the one the
// doc comments say. The reading rules below are a copy of nf-docs 0.4.0 `_parse_groovydoc_comment` (MIT), on purpose:
// tools stay standalone, and a second reader is what makes the check mean something.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { isRecord, type OracleCase } from "./cases.ts";
import type { Evaluation } from "./check.ts";
import { PIN_FILE } from "./paths.ts";
import type { CheckResult } from "./run.ts";

export type SourceDoc = {
  description: string;
  params: Map<string, string>;
  returns: Map<string, string>;
  /** An `@return <text>` with no name. */
  unnamed: string | null;
};

/** The body between `/**` and its end, as nf-docs reads it. */
export function parseGroovydoc(body: string): SourceDoc {
  const doc: string[] = [];
  const params = new Map<string, string>();
  const returns = new Map<string, string>();
  let unnamed: string | null = null;
  let section = "description";
  let current: (text: string) => void = () => {};
  const append = (read: () => string, write: (t: string) => void) => {
    current = (text) => write(`${read()} ${text}`);
  };
  for (const raw of body.split("\n")) {
    let line = raw.trim();
    if (line.startsWith("*")) line = line.slice(1).trim();
    if (line === "") {
      if (section === "description" && doc.length > 0) doc.push("");
      continue;
    }
    let m = /^@param\s+(\w+)\s*(.*)/.exec(line);
    if (m) {
      const name = m[1] as string;
      section = "param";
      params.set(name, (m[2] ?? "").trim());
      append(
        () => params.get(name) ?? "",
        (t) => params.set(name, t),
      );
      continue;
    }
    m = /^@returns?\s+(\w+)\s+(.*)/.exec(line);
    if (m) {
      const name = m[1] as string;
      section = "return";
      returns.set(name, (m[2] ?? "").trim());
      append(
        () => returns.get(name) ?? "",
        (t) => returns.set(name, t),
      );
      continue;
    }
    m = /^@returns?\s*(.*)/.exec(line);
    if (m) {
      section = "return";
      unnamed = (m[1] ?? "").trim();
      append(
        () => unnamed ?? "",
        (t) => {
          unnamed = t;
        },
      );
      continue;
    }
    if (/^Inputs?:/i.test(line)) {
      section = "input_bullets";
      continue;
    }
    if (/^Outputs?:/i.test(line)) {
      section = "output_bullets";
      continue;
    }
    m = /^-\s*-?\s*(\w+)\s*:\s*(.*)/.exec(line);
    if (m && (section === "input_bullets" || section === "output_bullets")) {
      const name = m[1] as string;
      const text = (m[2] ?? "").trim();
      const into = section === "input_bullets" ? params : returns;
      into.set(name, text);
      append(
        () => into.get(name) ?? "",
        (t) => into.set(name, t),
      );
      continue;
    }
    if (section === "description") {
      if (doc.length === 0 && /^[A-Z_0-9]+$/.test(line)) continue;
      doc.push(line);
    } else if (!line.startsWith("@")) {
      current(line);
    }
  }
  return {
    description: doc.join("\n").trim(),
    params,
    returns,
    unnamed,
  };
}

const nfFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name.startsWith(".")
      ? []
      : e.isDirectory()
        ? nfFiles(join(dir, e.name))
        : e.name.endsWith(".nf")
          ? [join(dir, e.name)]
          : [],
  );

/** The doc comment right before each `process NAME {` in the `.nf` files under `dir` (processes with none are left out). */
export function readProcessDocs(dir: string): Map<string, SourceDoc> {
  const docs = new Map<string, SourceDoc>();
  for (const file of nfFiles(dir).sort()) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(
      /\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*process\s+(\w+)\s*\{/g,
    ))
      docs.set(m[2] as string, parseGroovydoc(m[1] as string));
  }
  return docs;
}

/** Lines trimmed and blank lines dropped: nf-docs' docstring has no paragraph breaks (docs/research/upstream-bugs.md). */
const norm = (text: string): string =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .join("\n");

const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isRecord) : [];

/**
 * What differs between nf-docs' JSON and the doc comments, one line per field; empty when every description is there.
 * Every tag must name an input or output of the JSON, and a port with expected text must have it. `known` lists the
 * labels ("<process> input|output <name>") of quirks of nf-docs that must show up: they are taken out of the result,
 * and one that doesn't show up is itself a problem.
 */
export function checkDocsJson(
  json: unknown,
  docs: ReadonlyMap<string, SourceDoc>,
  known: readonly string[] = [],
): string[] {
  const found: { label: string; message: string }[] = [];
  const processes = list(isRecord(json) ? json.processes : undefined);
  for (const [name, doc] of docs) {
    const process = processes.find((p) => p.name === name);
    if (!process) {
      found.push({
        label: name,
        message: `${name} is missing from the nf-docs JSON`,
      });
      continue;
    }
    const report = (label: string, detail: string) =>
      found.push({ label, message: `${label}: ${detail}` });
    const check = (label: string, expected: string, actual: unknown) => {
      const got = typeof actual === "string" ? norm(actual) : "";
      if (got !== norm(expected))
        report(
          label,
          `expected ${JSON.stringify(norm(expected))}, got ${JSON.stringify(got)}`,
        );
    };
    check(`${name} docstring`, doc.description, process.docstring);
    const inputs = list(process.inputs);
    for (const [param, text] of doc.params) {
      const input = inputs.find((i) => i.name === param);
      const label = `${name} input ${param}`;
      if (input) check(label, text, input.description);
      else report(label, "missing from the nf-docs JSON");
    }
    const outputs = list(process.outputs);
    const keyOf = (o: Record<string, unknown>) => String(o.emit ?? o.name);
    for (const key of doc.returns.keys())
      if (!outputs.some((o) => keyOf(o) === key))
        report(`${name} output ${key}`, "missing from the nf-docs JSON");
    for (const output of outputs) {
      const key = keyOf(output);
      const label = `${name} output ${key}`;
      const expected = doc.returns.get(key) ?? doc.unnamed;
      if (expected !== null && expected !== undefined)
        check(label, expected, output.description);
      else if (
        typeof output.description === "string" &&
        output.description !== ""
      )
        report(
          label,
          `unexpected description ${JSON.stringify(output.description)}`,
        );
    }
  }
  const labels = new Set(found.map((f) => f.label));
  return [
    ...found.filter((f) => !known.includes(f.label)).map((f) => f.message),
    ...known
      .filter((k) => !labels.has(k))
      .map((k) => `${k}: the known nf-docs quirk no longer shows up`),
  ];
}

export type NfDocsPin = { version: string; sha256: string };
export type LanguageServerPin = { tag: string; url: string; sha256: string };

const pinOf = (file: string, key: string, fields: string[]): unknown => {
  const root: unknown = JSON.parse(readFileSync(file, "utf8"));
  const pin = isRecord(root) ? root[key] : undefined;
  if (!isRecord(pin) || fields.some((f) => typeof pin[f] !== "string"))
    throw new Error(`${file}: "${key}" needs ${fields.join(", ")}`);
  return pin;
};

/** The nf-docs release the oracle needs (`nfDocs` in upstream.json). */
export const loadNfDocsPin = (file: string = PIN_FILE): NfDocsPin =>
  pinOf(file, "nfDocs", ["version", "sha256"]) as NfDocsPin;

/** The language server jar nf-docs reads declarations through (`languageServer` in upstream.json). */
export const loadLanguageServerPin = (
  file: string = PIN_FILE,
): LanguageServerPin =>
  pinOf(file, "languageServer", ["tag", "url", "sha256"]) as LanguageServerPin;

const sha256 = (file: string): string =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

/** `<cache>/<tag>/language-server-all.jar`, downloaded with curl (which honours the proxy) and checked against the pin. */
export function ensureLanguageServer(
  pin: LanguageServerPin,
  cacheDir: string,
): string {
  const jar = join(cacheDir, pin.tag, "language-server-all.jar");
  if (existsSync(jar) && sha256(jar) === pin.sha256) return jar;
  mkdirSync(dirname(jar), { recursive: true });
  const part = `${jar}.part`;
  const result = spawnSync(
    "curl",
    ["-fsSL", "--retry", "3", "-o", part, pin.url],
    { encoding: "utf8" },
  );
  if (result.error || result.status !== 0) {
    rmSync(part, { force: true });
    throw new Error(
      `could not download ${pin.url}: ${result.error?.message ?? result.stderr.trim()}`,
    );
  }
  const actual = sha256(part);
  if (actual !== pin.sha256) {
    rmSync(part, { force: true });
    throw new Error(
      `SHA-256 mismatch for ${pin.url}: expected ${pin.sha256}, got ${actual}`,
    );
  }
  renameSync(part, jar);
  return jar;
}

/** The version `nf-docs --version` prints ("nf-docs, version 0.4.0"); null when it isn't there. */
export function nfDocsVersion(nfDocs: string): string | null {
  const r = spawnSync(nfDocs, ["--version"], { encoding: "utf8" });
  return (
    /version\s+(\d+\.\d+\.\d+)/.exec(`${r.stdout}${r.stderr}`)?.[1] ?? null
  );
}

export type DocsRun = { status: number | null; stdout: string; stderr: string };
export type DocsOptions = {
  nfDocs: string;
  jar: string;
  runsDir: string;
  log?: (line: string) => void;
  /** Runs `command` (the nf-docs executable first); the JSON is written to `outFile`. Default: spawn it. */
  generate?: (command: string[], outFile: string) => DocsRun;
};

const spawnGenerate = (command: string[]): DocsRun => {
  const r = spawnSync(command[0] as string, command.slice(1), {
    encoding: "utf8",
    timeout: 300_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    status: r.status,
    stdout: r.stdout ?? "",
    stderr: `${r.stderr ?? ""}${r.error ? r.error.message : ""}`,
  };
};

/** In a fresh copy of the case: `nf-docs generate --format json`, then `checkDocsJson` against the case's doc comments. */
export function runDocsCase(c: OracleCase, options: DocsOptions): CheckResult {
  const {
    nfDocs,
    jar,
    runsDir,
    log = () => {},
    generate = spawnGenerate,
  } = options;
  const dir = join(runsDir, `${c.id}.docs`);
  const outFile = join(runsDir, `${c.id}.docs.json`);
  rmSync(dir, { recursive: true, force: true });
  rmSync(outFile, { force: true });
  mkdirSync(runsDir, { recursive: true });
  cpSync(c.dir, dir, { recursive: true });
  const command = [
    nfDocs,
    "generate",
    dir,
    "--format",
    "json",
    "--no-cache",
    "-o",
    outFile,
    "--language-server",
    jar,
  ];
  log(`${c.id}: nf-docs generate --format json`);
  const started = Date.now();
  const result = generate(command, outFile);
  const problems: string[] = [];
  if (result.status !== 0) {
    problems.push(`nf-docs exited with ${result.status}`);
  } else if (!existsSync(outFile)) {
    problems.push("nf-docs wrote no JSON");
  } else {
    try {
      problems.push(
        ...checkDocsJson(
          JSON.parse(readFileSync(outFile, "utf8")),
          readProcessDocs(dir),
          c.docs?.known ?? [],
        ),
      );
    } catch (error) {
      problems.push(`nf-docs JSON: ${(error as Error).message}`);
    }
  }
  const logFile = join(runsDir, `${c.id}.docs.log`);
  writeFileSync(
    logFile,
    [
      `$ ${command.join(" ")}`,
      `exit: ${result.status}`,
      "--- stdout ---",
      result.stdout,
      "--- stderr ---",
      result.stderr,
      "",
    ].join("\n"),
  );
  const evaluation: Evaluation = {
    actual: problems.length === 0 ? "ok" : "error",
    matched: problems.length === 0,
    problems,
    errors: [],
    warnings: [],
  };
  return {
    ...evaluation,
    caseId: c.id,
    kind: "docs",
    command: command.slice(1),
    expected: "ok",
    exitCode: result.status,
    durationMs: Date.now() - started,
    logFile,
  };
}
