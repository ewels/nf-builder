import { describe, expect, it } from "vitest";
import { createEngineService, type EngineRefusal, metroHash } from "../../src";
import { readMetroHeader } from "../../src/metro/format";
import { svgSourceHash } from "../../src/metro/svg";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};
const proc = (n: string) =>
  `process ${n} {\n    input:\n    val x\n\n    output:\n    val y\n\n    script:\n    '${n}'\n}\n`;
const MAIN = `${proc("A")}\n${proc("B")}\n${proc("C")}\nworkflow {\n    a = A(channel.of(1))\n    B(a)\n}\n`;
const MMD = "assets/metro_map.mmd";
const target = { path: "main.nf", workflow: null };

async function opened() {
  const service = createEngineService();
  await service.open({
    version,
    files: [
      { path: "main.nf", text: MAIN },
      { path: "README.md", text: "# P\n" },
    ],
  });
  const revision = must(await service.metroPreview()).revision;
  must(await service.apply({ kind: "addMetroMap" }, revision));
  return service;
}
const rev = async (service: Awaited<ReturnType<typeof opened>>) =>
  must(await service.metroPreview()).revision;

describe("F-607 engine service metro map", () => {
  it("F-607 step 2 FI-52: adding a call adds a station to the .mmd in the same undo step; undo restores main.nf and the .mmd byte for byte", async () => {
    const service = await opened();
    const before = {
      main: await service.readFile("main.nf"),
      mmd: await service.readFile(MMD),
    };
    expect(before.mmd).not.toContain("c[C]");
    const applied = must(
      await service.apply(
        { kind: "addCall", target, callee: "C" },
        await rev(service),
      ),
    ) as {
      files: readonly { path: string }[];
      history: { undoDepth?: number };
    };
    expect(applied.files.map((f) => f.path).sort()).toEqual([MMD, "main.nf"]);
    expect(await service.readFile(MMD)).toContain("c[C]");
    // the marker follows the new body
    const preview = must(await service.metroPreview());
    expect(preview.handEdited).toBe(false);
    // no manifest.name in this project (F-712: Add metro map starts its Title from it)
    expect(preview.title).toBeNull();
    expect(preview.current).toBe(preview.generated);
    must(await service.undo(await rev(service)));
    expect(await service.readFile("main.nf")).toBe(before.main);
    expect(await service.readFile(MMD)).toBe(before.mmd);
    must(await service.redo(await rev(service)));
    expect(await service.readFile(MMD)).toContain("c[C]");
  });

  it("F-607 FI-52: an edit that doesn't change the projection leaves the .mmd alone", async () => {
    const service = await opened();
    const before = await service.readFile(MMD);
    const applied = must(
      await service.apply(
        { kind: "replaceFileText", path: "README.md", text: "# Q\n" },
        await rev(service),
      ),
    ) as { files: readonly { path: string }[] };
    expect(applied.files.map((f) => f.path)).toEqual(["README.md"]);
    expect(await service.readFile(MMD)).toBe(before);
  });

  it("F-607 step 3 FI-52: after a hand edit, a canvas change leaves the .mmd untouched and a metro-out-of-date warning with the regenerate action appears; metroPreview returns current and generated; regenerateMetroMap clears it", async () => {
    const service = await opened();
    const generated = (await service.readFile(MMD)) as string;
    const mine = `${generated}%% mine\n`;
    must(
      await service.apply(
        { kind: "replaceFileText", path: MMD, text: mine },
        await rev(service),
      ),
    );
    const codes = async () =>
      must(await service.diagnostics()).diagnostics.filter(
        (d) => d.code === "metro-out-of-date",
      );
    // an unchanged graph: no warning
    expect(await codes()).toEqual([]);
    must(
      await service.apply(
        { kind: "addCall", target, callee: "C" },
        await rev(service),
      ),
    );
    expect(await service.readFile(MMD)).toBe(mine);
    const [warning] = await codes();
    expect(warning).toMatchObject({
      path: MMD,
      severity: "warning",
      action: { kind: "regenerateMetroMap" },
      message:
        "Metro map out of date: assets/metro_map.mmd was edited by hand, so it no longer follows the canvas.",
    });
    expect(warning?.range.line).toBe(1);
    const preview = must(await service.metroPreview());
    expect(preview).toMatchObject({ current: mine, handEdited: true });
    expect(preview.generated).toContain("c[C]");
    expect(preview.stations).toBe(3);
    must(await service.apply({ kind: "regenerateMetroMap" }, preview.revision));
    expect(await codes()).toEqual([]);
    expect(await service.readFile(MMD)).toBe(preview.generated);
    expect(must(await service.metroPreview()).handEdited).toBe(false);
  });

  it("F-607 FI-54: setMetroSvg writes the marked SVG, doesn't advance the revision or history, and refuses a stale source", async () => {
    const service = await opened();
    const preview = must(await service.metroPreview());
    const historyBefore = await service.history();
    const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg></svg>\n';
    const written = must(
      await service.setMetroSvg({ mmd: preview.current as string, svg }),
    );
    expect(written.files.map((f) => f.path)).toEqual([
      "docs/images/metro_map.svg",
    ]);
    const text = await service.readFile("docs/images/metro_map.svg");
    expect(svgSourceHash(text as string)).toBe(
      metroHash(preview.current as string),
    );
    expect(must(await service.metroPreview()).revision).toBe(preview.revision);
    expect(await service.history()).toEqual(historyBefore);
    // writing the same thing again changes nothing
    expect(
      must(await service.setMetroSvg({ mmd: preview.current as string, svg }))
        .files,
    ).toEqual([]);
    expect(
      await service.setMetroSvg({ mmd: "something else\n", svg }),
    ).toMatchObject({ ok: false, code: "stale" });
  });

  it("F-607 FI-54: setMetroSvg leaves an SVG without the builder's marker alone", async () => {
    const service = createEngineService();
    await service.open({
      version,
      files: [
        { path: "main.nf", text: MAIN },
        { path: "assets/metro_map.mmd", text: "graph LR\n    a[A]\n" },
        { path: "docs/images/metro_map.svg", text: "<svg>mine</svg>\n" },
      ],
    });
    const refused = await service.setMetroSvg({
      mmd: "graph LR\n    a[A]\n",
      svg: "<svg>theirs</svg>\n",
    });
    expect(refused).toMatchObject({ ok: false, code: "invalid" });
    expect(await service.readFile("docs/images/metro_map.svg")).toBe(
      "<svg>mine</svg>\n",
    );
  });

  it("F-607 FI-52: a change that touches no .nf file and no nextflow.config doesn't regenerate the map", async () => {
    const service = await opened();
    const before = await service.readFile(MMD);
    const result = must(
      await service.writeFiles([{ path: "README.md", text: "# Q\n" }]),
    ) as { files: readonly { path: string }[] };
    expect(result.files.map((f) => f.path)).toEqual(["README.md"]);
    expect(await service.readFile(MMD)).toBe(before);
  });

  it("F-723 step 2 FI-52: adding a call keeps the settings in the same undo step", async () => {
    const service = await opened();
    must(
      await service.apply(
        {
          kind: "updateMetroMap",
          style: "seqera",
          line: { id: "main", name: "Reads", colour: "#e7298a" },
        },
        await rev(service),
      ),
    );
    const before = await service.readFile(MMD);
    const applied = must(
      await service.apply(
        { kind: "addCall", target, callee: "C" },
        await rev(service),
      ),
    ) as { files: readonly { path: string }[] };
    expect(applied.files.map((f) => f.path).sort()).toEqual([MMD, "main.nf"]);
    const after = await service.readFile(MMD);
    expect(after).toContain("c[C]");
    expect(after).toContain("%%metro style: seqera\n");
    expect(after).toContain("| Reads | #e7298a\n");
    must(await service.undo(await rev(service)));
    expect(await service.readFile(MMD)).toBe(before);
  });

  it("F-723 FI-52: renaming a line by hand isn't out of date until the workflow changes", async () => {
    const service = await opened();
    must(
      await service.apply(
        { kind: "updateMetroMap", line: { id: "main", name: "Reads" } },
        await rev(service),
      ),
    );
    const mine = ((await service.readFile(MMD)) as string).replace(
      "Reads",
      "Mine",
    );
    must(
      await service.apply(
        { kind: "replaceFileText", path: MMD, text: mine },
        await rev(service),
      ),
    );
    const codes = async () =>
      must(await service.diagnostics()).diagnostics.filter(
        (d) => d.code === "metro-out-of-date",
      );
    expect(await codes()).toEqual([]);
    must(
      await service.apply(
        { kind: "addCall", target, callee: "C" },
        await rev(service),
      ),
    );
    expect(await codes()).toHaveLength(1);
  });

  it.each([
    ["a double space", "my  pipe"],
    ["a tab and a no-break space", "my\tpipe\u00a0two"],
  ])(
    "F-723 FI-50 FI-52: %s in manifest.name is drawn as written, and a hand-added line isn't out of date",
    async (_what, name) => {
      const service = createEngineService();
      const config = `manifest {\n    name = '${name}'\n}\n`;
      await service.open({
        version,
        files: [
          { path: "main.nf", text: MAIN },
          { path: "nextflow.config", text: config },
        ],
      });
      // the Add dialog sends the title it started from: the name isn't rewritten
      must(
        await service.apply(
          { kind: "addMetroMap", title: name },
          await rev(service),
        ),
      );
      expect(await service.readFile("nextflow.config")).toContain(
        `name = '${name}'`,
      );
      // as origin/main writes it: the body with the title untouched, and no workflow hash
      const mmd = (await service.readFile(MMD)) as string;
      const header = readMetroHeader(mmd);
      expect(mmd).toContain(`\n%%metro title: ${name}\n`);
      expect(header).toMatchObject({
        hash: header?.bodyHash,
        workflowHash: null,
      });
      must(
        await service.apply(
          { kind: "replaceFileText", path: MMD, text: `${mmd}%% mine\n` },
          await rev(service),
        ),
      );
      expect(
        must(await service.diagnostics()).diagnostics.filter(
          (d) => d.code === "metro-out-of-date",
        ),
      ).toEqual([]);
    },
  );
});
