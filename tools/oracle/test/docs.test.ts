import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { OracleCase } from "../src/cases.ts";
import { loadManifest } from "../src/cases.ts";
import { main } from "../src/cli.ts";
import {
  checkDocsJson,
  parseGroovydoc,
  readProcessDocs,
  runDocsCase,
} from "../src/docs.ts";
import { REPO_ROOT } from "../src/paths.ts";

const tmp = (): string => mkdtempSync(join(tmpdir(), "oracle-docs-"));

const SOURCE = `nextflow.enable.types = true

/**
 * Writes a greeting to a file.
 *
 * @param name Who to greet
 * @return text The greeting file
 */
process GREET {
    input:
    name: String

    output:
    text: Path = file('greeting.txt')

    script:
    'x'
}

process PLAIN {
    script:
    'y'
}
`;

const caseDir = (): string => {
  const dir = tmp();
  mkdirSync(join(dir, "modules"));
  writeFileSync(join(dir, "modules", "main.nf"), SOURCE);
  return dir;
};

const json = (over: { docstring?: string; input?: string; output?: string }) =>
  JSON.stringify({
    processes: [
      {
        name: "GREET",
        docstring: over.docstring ?? "Writes a greeting to a file.",
        inputs: [{ name: "name", description: over.input ?? "Who to greet" }],
        outputs: [
          {
            name: "text",
            emit: "text",
            description: over.output ?? "The greeting file",
          },
        ],
      },
      { name: "PLAIN", docstring: "", inputs: [], outputs: [] },
    ],
    workflows: [],
  });

describe("F-311 docs oracle", () => {
  it("F-311 step 4 LA-51: parseGroovydoc reads tags and lists as nf-docs 0.4.0 does", () => {
    const tags = parseGroovydoc(
      "\n * Text.\n *\n * @param a A thing,\n *   continued\n * @return out The out\n * @return Done\n",
    );
    expect(tags.description).toBe("Text.");
    expect(tags.params.get("a")).toBe("A thing, continued");
    expect(tags.returns.get("out")).toBe("The out");
    expect(tags.unnamed).toBe("Done");
    const lists = parseGroovydoc(
      "\n * Counts.\n *\n * Inputs:\n *   - n: how many\n *   - - m: more\n * Outputs:\n *   - c: the count\n",
    );
    expect([...lists.params]).toEqual([
      ["n", "how many"],
      ["m", "more"],
    ]);
    expect(lists.returns.get("c")).toBe("the count");
  });

  it("F-311 step 4: readProcessDocs reads the comment right before each process, in every .nf file of the case", () => {
    const docs = readProcessDocs(caseDir());
    expect([...docs.keys()]).toEqual(["GREET"]);
    expect(docs.get("GREET")?.params.get("name")).toBe("Who to greet");
  });

  it("F-311 step 4: the docs check passes on the recorded nf-docs JSON and fails, naming the field, when a description is missing", () => {
    const docs = readProcessDocs(caseDir());
    expect(checkDocsJson(JSON.parse(json({})), docs)).toEqual([]);
    expect(
      checkDocsJson(JSON.parse(json({ input: "" })), docs).join("\n"),
    ).toMatch(/GREET input name: expected "Who to greet", got ""/);
    expect(
      checkDocsJson(JSON.parse(json({ output: "" })), docs).join("\n"),
    ).toMatch(/GREET output text: expected "The greeting file", got ""/);
    expect(
      checkDocsJson(JSON.parse(json({ docstring: "Other." })), docs).join("\n"),
    ).toMatch(
      /GREET docstring: expected "Writes a greeting to a file.", got "Other."/,
    );
    expect(checkDocsJson({ processes: [] }, docs).join("\n")).toMatch(
      /GREET is missing from the nf-docs JSON/,
    );
  });

  it("F-311 step 4 LA-50: the docs check fails when a tag names an input or output the JSON lacks, or a port gets a description it shouldn't, unless the case records it as known", () => {
    const docs = readProcessDocs(caseDir());
    const noOutputs = {
      processes: [
        {
          name: "GREET",
          docstring: "Writes a greeting to a file.",
          inputs: [{ name: "name", description: "Who to greet" }],
          outputs: [],
        },
      ],
    };
    expect(checkDocsJson(noOutputs, docs).join("\n")).toMatch(
      /GREET output text: missing from the nf-docs JSON/,
    );
    const noInputs = {
      processes: [
        {
          name: "GREET",
          docstring: "Writes a greeting to a file.",
          inputs: [],
          outputs: [
            { name: "text", emit: "text", description: "The greeting file" },
          ],
        },
      ],
    };
    expect(checkDocsJson(noInputs, docs).join("\n")).toMatch(
      /GREET input name: missing from the nf-docs JSON/,
    );
    // a recorded quirk is taken out; one that stops showing up is a problem
    expect(checkDocsJson(noOutputs, docs, ["GREET output text"])).toEqual([]);
    expect(
      checkDocsJson(JSON.parse(json({})), docs, ["GREET output text"]),
    ).toEqual([
      "GREET output text: the known nf-docs quirk no longer shows up",
    ]);
    // a description where the comment has none
    const extra = JSON.parse(json({}));
    extra.processes[0].outputs.push({
      name: "log",
      emit: "log",
      description: "Surprise",
    });
    expect(checkDocsJson(extra, docs).join("\n")).toMatch(
      /GREET output log: unexpected description "Surprise"/,
    );
  });

  it("F-311 step 4: runDocsCase runs nf-docs generate with the pinned jar and checks its JSON", () => {
    const dir = caseDir();
    const c: OracleCase = {
      id: "c1",
      dir,
      about: "a",
      spec: ["F-311"],
      sources: ["u"],
      docs: { expect: "ok", known: [] },
    };
    const calls: string[][] = [];
    const run = (over: Parameters<typeof json>[0]) =>
      runDocsCase(c, {
        nfDocs: "/bin/nf-docs",
        jar: "/x/ls.jar",
        runsDir: join(tmp(), "runs"),
        generate: (command, outFile) => {
          calls.push(command);
          writeFileSync(outFile, json(over));
          return { status: 0, stdout: "", stderr: "" };
        },
      });
    const ok = run({});
    expect(ok.matched).toBe(true);
    expect(ok.kind).toBe("docs");
    expect(calls[0]?.slice(0, 2)).toEqual(["/bin/nf-docs", "generate"]);
    expect(calls[0]).toContain("--language-server");
    expect(calls[0]).toContain("/x/ls.jar");
    expect(calls[0]).toContain("--no-cache");
    const bad = run({ output: "" });
    expect(bad.matched).toBe(false);
    expect(bad.problems.join("\n")).toMatch(/GREET output text/);
  });

  it("F-311 step 4: a docs key is accepted in a case, and must be {expect: ok}", () => {
    const dir = tmp();
    mkdirSync(join(dir, "one"));
    writeFileSync(join(dir, "one", "main.nf"), "");
    const file = join(dir, "cases.yaml");
    const entry = (docs: string) => `cases:
  - id: one
    about: a
    spec: [F-311]
    sources: [u]
    ${docs}
`;
    writeFileSync(file, entry("docs: { expect: ok }"));
    expect(loadManifest(file).cases[0]?.docs).toEqual({
      expect: "ok",
      known: [],
    });
    writeFileSync(file, entry("docs: { expect: error }"));
    expect(() => loadManifest(file)).toThrow(/docs.expect must be ok/);
  });

  it("F-311 step 4: the nf-docs JSON recorded for f311-doc-described passes the docs check without Python", () => {
    const recorded = JSON.parse(
      readFileSync(
        join(
          import.meta.dirname,
          "fixtures",
          "nf-docs-f311-doc-described.json",
        ),
        "utf8",
      ),
    );
    const docs = readProcessDocs(
      join(REPO_ROOT, "tools/oracle/cases/f311-doc-described"),
    );
    expect(docs.size).toBe(1);
    expect(checkDocsJson(recorded, docs)).toEqual([]);
  });

  it("ADR-0072: nf-docs-requirements.txt pins the nf-docs version and wheel hash of upstream.json, and every package has a hash", () => {
    const pin = JSON.parse(
      readFileSync(join(REPO_ROOT, "packages/lang-2610/upstream.json"), "utf8"),
    ).nfDocs;
    const text = readFileSync(
      join(REPO_ROOT, "tools/oracle/nf-docs-requirements.txt"),
      "utf8",
    );
    const blocks = text
      .split(/\n(?=[A-Za-z0-9._-]+==)/)
      .filter((b) => /^[A-Za-z0-9._-]+==/.test(b));
    expect(blocks.length).toBeGreaterThan(5);
    for (const block of blocks)
      expect(block, block.split("\n")[0]).toMatch(/--hash=sha256:[0-9a-f]{64}/);
    const own = blocks.find((b) => b.startsWith("nf-docs=="));
    expect(own).toContain(`nf-docs==${pin.version}`);
    expect(own).toContain(`--hash=sha256:${pin.sha256}`);
  });

  it("F-311 step 4 ADR-0072: pnpm oracle skips docs checks without --nf-docs, and with it runs them and refuses another nf-docs version", () => {
    const dir = tmp();
    const id = "c1";
    mkdirSync(join(dir, id, "modules"), { recursive: true });
    writeFileSync(join(dir, id, "main.nf"), "");
    writeFileSync(join(dir, id, "modules", "main.nf"), SOURCE);
    const manifest = join(dir, "cases.yaml");
    writeFileSync(
      manifest,
      `cases:\n  - id: ${id}\n    about: a\n    spec: [F-311]\n    sources: [u]\n    lint: { expect: ok }\n    docs: { expect: ok }\n`,
    );
    const exec = (args: readonly string[]) => ({
      status: 0,
      signal: null,
      stdout:
        args[0] === "lint"
          ? '{"errors":[],"warnings":[]}'
          : "version 1.2.3 build 1",
      stderr: "",
      durationMs: 1,
    });
    const base = {
      pin: { version: "1.2.3", sha256: "a".repeat(64) },
      exec,
      env: {},
      oracleCache: join(dir, "cache"),
    };
    const out: string[] = [];
    expect(
      main(["--manifest", manifest], { ...base, write: (l) => out.push(l) }),
    ).toBe(0);
    expect(out.join("\n")).toMatch(/skipping the docs check on c1/);
    expect(out.join("\n")).not.toMatch(/ docs$/m);
    const ran: string[][] = [];
    const docs = {
      jar: "/x/ls.jar",
      version: "0.4.0",
      generate: (command: string[], outFile: string) => {
        ran.push(command);
        writeFileSync(outFile, json({}));
        return { status: 0, stdout: "", stderr: "" };
      },
    };
    const lines: string[] = [];
    expect(
      main(["--manifest", manifest, "--nf-docs", "/bin/nf-docs"], {
        ...base,
        docs,
        write: (l) => lines.push(l),
      }),
    ).toBe(0);
    expect(ran).toHaveLength(1);
    expect(lines.join("\n")).toMatch(/ok +c1 docs/);
    const wrong: string[] = [];
    expect(
      main(["--manifest", manifest, "--nf-docs", "/bin/nf-docs"], {
        ...base,
        docs: { ...docs, version: "0.3.0" },
        write: (l) => wrong.push(l),
      }),
    ).toBe(3);
    expect(wrong.join("\n")).toMatch(/expected nf-docs 0.4.0, got 0.3.0/);
  });
});
