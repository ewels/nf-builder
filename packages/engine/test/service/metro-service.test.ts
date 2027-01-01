import { describe, expect, it } from "vitest";
import { createEngineService, type EngineRefusal, metroHash } from "../../src";
import { METRO_HEADER } from "../../src/metro/format";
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
  it("F-727 FI-52: a change to the workflow leaves the map's text alone, and Build from workflow brings it up to date", async () => {
    const service = await opened();
    const before = (await service.readFile(MMD)) as string;
    const applied = must(
      await service.apply(
        { kind: "addCall", target, callee: "C" },
        await rev(service),
      ),
    ) as { files: readonly { path: string }[] };
    expect(applied.files.map((f) => f.path)).toEqual(["main.nf"]);
    expect(await service.readFile(MMD)).toBe(before);
    must(
      await service.writeFiles([
        { path: "main.nf", text: MAIN.replace("    B(a)\n", "    C(a)\n") },
      ]),
    );
    expect(await service.readFile(MMD)).toBe(before);
    const preview = must(await service.metroPreview());
    // no manifest.name in this project (F-712: Add metro map starts its Title from it)
    expect(preview.title).toBeNull();
    expect(preview.current).toBe(before);
    expect(preview.generated).toContain("c[C]");
    expect(preview.stations).toBe(2);
    expect(
      must(await service.diagnostics()).diagnostics.filter(
        (d) => d.path === MMD,
      ),
    ).toEqual([]);
    must(await service.apply({ kind: "regenerateMetroMap" }, preview.revision));
    expect(await service.readFile(MMD)).toBe(preview.generated);
    must(await service.undo(await rev(service)));
    expect(await service.readFile(MMD)).toBe(before);
  });

  it("F-727 FI-52: metroDifferences lists a new process and a dead link of the map at a path, and is null without the file or an entry workflow", async () => {
    const service = await opened();
    expect(must((await service.metroDifferences(MMD)) as object)).toMatchObject(
      {
        added: [],
        removed: [],
        processes: ["A", "B"],
      },
    );
    must(
      await service.writeFiles([
        {
          path: "main.nf",
          text: `${proc("A")}\n${proc("C")}\nworkflow {\n    C(A(channel.of(1)))\n}\n`,
        },
      ]),
    );
    const found = await service.metroDifferences(MMD);
    expect(found).toMatchObject({
      revision: await rev(service),
      added: [{ process: "C", pattern: "^C$", from: ["a"] }],
      removed: [{ station: "b", pattern: "^B$", only: true }],
    });
    expect(await service.metroDifferences("docs/no.mmd")).toBeNull();
    const empty = createEngineService();
    expect(await empty.metroDifferences(MMD)).toMatchObject({
      ok: false,
      code: "no-project",
    });
    await empty.open({ version, files: [{ path: MMD, text: "graph LR\n" }] });
    expect(await empty.metroDifferences(MMD)).toBeNull();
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
    const marked = `${METRO_HEADER}\ngraph LR\n    a[A]\n`;
    const service = createEngineService();
    await service.open({
      version,
      files: [
        { path: "main.nf", text: MAIN },
        { path: "assets/metro_map.mmd", text: marked },
        { path: "docs/images/metro_map.svg", text: "<svg>mine</svg>\n" },
      ],
    });
    const refused = await service.setMetroSvg({
      mmd: marked,
      svg: "<svg>theirs</svg>\n",
    });
    expect(refused).toMatchObject({ ok: false, code: "invalid" });
    expect(await service.readFile("docs/images/metro_map.svg")).toBe(
      "<svg>mine</svg>\n",
    );
  });

  it("F-723 step 2 FI-52: Build from workflow keeps the settings", async () => {
    const service = await opened();
    const mine = ((await service.readFile(MMD)) as string).replace(
      "%%metro line: main | Main | #4f7cff",
      "%%metro style: seqera\n%%metro line: main | Reads | #e7298a",
    );
    must(
      await service.apply(
        { kind: "replaceFileText", path: MMD, text: mine },
        await rev(service),
      ),
    );
    must(
      await service.apply(
        { kind: "addCall", target, callee: "C" },
        await rev(service),
      ),
    );
    must(
      await service.apply({ kind: "regenerateMetroMap" }, await rev(service)),
    );
    const after = await service.readFile(MMD);
    expect(after).toContain("c[C]");
    expect(after).toContain("%%metro style: seqera\n");
    expect(after).toContain("| Reads | #e7298a\n");
  });

  it.each([
    ["a double space", "my  pipe"],
    ["a tab and a no-break space", "my\tpipe\u00a0two"],
  ])(
    "F-723 FI-50: %s in manifest.name is drawn as written",
    async (_, name) => {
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
      expect(await service.readFile(MMD)).toContain(
        `\n%%metro title: ${name}\n`,
      );
    },
  );
});

describe("F-724 engine service and imported maps", () => {
  const SVG = "docs/images/metro_map.svg";
  const theirs = "%%metro title: mine\ngraph LR\n    a[A]\n";
  const picture = "<svg>mine</svg>\n";
  const open = async (files: Record<string, string>) => {
    const service = createEngineService();
    await service.open({
      version,
      files: Object.entries({ "main.nf": MAIN, ...files }).map(
        ([path, text]) => ({ path, text }),
      ),
    });
    return service;
  };
  const draw = async (service: Awaited<ReturnType<typeof open>>) =>
    must(
      await service.setMetroSvg({
        mmd: (await service.readFile(MMD)) as string,
        svg: "<svg>drawn</svg>\n",
      }),
    );

  it("F-724 step 3 AR-23: after replacing and redrawing, one undo restores both files byte for byte; redo works", async () => {
    const service = await open({ [MMD]: theirs, [SVG]: picture });
    must(
      await service.apply(
        { kind: "regenerateMetroMap", replaceSvg: true },
        await rev(service),
      ),
    );
    const generated = await service.readFile(MMD);
    expect(await service.readFile(SVG)).toBeNull();
    await draw(service);
    const drawn = await service.readFile(SVG);
    must(await service.undo(await rev(service)));
    expect(await service.readFile(MMD)).toBe(theirs);
    expect(await service.readFile(SVG)).toBe(picture);
    must(await service.redo(await rev(service)));
    expect(await service.readFile(MMD)).toBe(generated);
    expect(await service.readFile(SVG)).toBeNull();
    await draw(service);
    expect(await service.readFile(SVG)).toBe(drawn);
    must(await service.undo(await rev(service)));
    expect(await service.readFile(SVG)).toBe(picture);
  });

  it("F-724 FI-54: undoing a deleted SVG that was redrawn works and keeps the history", async () => {
    const service = await open({ "README.md": "# P\n" });
    must(await service.apply({ kind: "addMetroMap" }, await rev(service)));
    await draw(service);
    const before = await service.readFile(SVG);
    must(
      await service.apply(
        { kind: "deleteFile", path: SVG },
        await rev(service),
      ),
    );
    await draw(service);
    must(await service.undo(await rev(service)));
    expect(await service.readFile(SVG)).toBe(before);
    expect((await service.history()).undoCount).toBe(1);
    must(await service.redo(await rev(service)));
    expect(await service.readFile(SVG)).toBeNull();
  });

  it("F-724 step 1 FI-54: setMetroSvg refuses an unmarked map", async () => {
    const service = await open({ [MMD]: theirs });
    expect(
      await service.setMetroSvg({ mmd: theirs, svg: "<svg/>\n" }),
    ).toMatchObject({
      ok: false,
      code: "invalid",
      message:
        "assets/metro_map.mmd wasn't made by nf-builder, so its drawing isn't saved. Nothing was saved.",
    });
    expect(await service.readFile(SVG)).toBeNull();
  });

  it("F-724: metroPreview says none, own or foreign", async () => {
    const kind = async (service: Awaited<ReturnType<typeof open>>) =>
      must(await service.metroPreview()).svg;
    expect(await kind(await open({}))).toBe("none");
    expect(await kind(await open({ [SVG]: picture }))).toBe("foreign");
    const service = await opened();
    await draw(service);
    expect(await kind(service)).toBe("own");
  });
});
