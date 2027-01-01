import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { METRO_MMD_PATH } from "../../src/metro/paths";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const proc = (n: string) =>
  `process ${n} {\n    input:\n    val x\n\n    output:\n    val y\n\n    script:\n    '${n}'\n}\n`;
const MAIN = `${proc("A")}\n${proc("B")}\nworkflow {\n    a = A(channel.of(1))\n    B(a)\n}\n`;
const files = {
  "main.nf": MAIN,
  "nextflow.config": "manifest {\n    name = 'pipe'\n}\n",
  "README.md": "# P\n",
};
const add = { kind: "addMetroMap" } as const;
const regenerate = { kind: "regenerateMetroMap" } as const;

describe("F-607 addMetroMap and regenerateMetroMap", () => {
  it("F-607 FI-50 FI-53: addMetroMap is one undo step and undo restores every byte", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const result = accepted(state, add);
    expect(result.patches.map((p) => p.path).sort()).toEqual([
      "README.md",
      METRO_MMD_PATH,
      "nextflow.config",
    ]);
    commit(state, result);
    const after = texts(state);
    expect(after[METRO_MMD_PATH]).toContain("%%metro title: pipe\n");
    expect(after[METRO_MMD_PATH]).toContain("    a -->|main| b\n");
    expect(after["nextflow.config"]).toBe(
      "manifest {\n    name = 'pipe'\n    diagram = 'docs/images/metro_map.svg'\n}\n",
    );
    expect(after["README.md"]).toBe(
      "# P\n\n## Metro map\n\n![Metro map of the pipeline](docs/images/metro_map.svg)\n",
    );
    const undone = applyPatches(new Map(Object.entries(after)), result.inverse);
    for (const [path, text] of undone.files)
      if (text !== null) expect(text).toBe(before[path]);
    expect(
      result.inverse.filter((p) => p.kind === "delete").map((p) => p.path),
    ).toEqual([METRO_MMD_PATH]);
  });

  it("F-607 FI-53: a missing config or README is created, an existing diagram value is replaced, a README that names the SVG is left", async () => {
    const bare = await stateFor({ "main.nf": MAIN });
    commit(bare, accepted(bare, add));
    expect(texts(bare)["nextflow.config"]).toBe(
      "manifest {\n    diagram = 'docs/images/metro_map.svg'\n}\n",
    );
    expect(texts(bare)["README.md"]).toContain("## Metro map");
    const other = await stateFor({
      ...files,
      "nextflow.config": "manifest {\n    diagram = 'other.svg'\n}\n",
      "README.md": "![x](docs/images/metro_map.svg)\n",
    });
    const result = accepted(other, add);
    expect(result.patches.map((p) => p.path)).not.toContain("README.md");
    commit(other, result);
    expect(texts(other)["nextflow.config"]).toBe(
      "manifest {\n    diagram = 'docs/images/metro_map.svg'\n}\n",
    );
  });

  it("F-712 step 5 FI-50 FI-54: addMetroMap with readme false leaves README.md; a title sets manifest.name and the map's title; one undo step", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const result = accepted(state, {
      kind: "addMetroMap",
      title: "My pipeline",
      readme: false,
    });
    expect(result.patches.map((p) => p.path).sort()).toEqual([
      METRO_MMD_PATH,
      "nextflow.config",
    ]);
    commit(state, result);
    const after = texts(state);
    expect(after["README.md"]).toBe("# P\n");
    expect(after[METRO_MMD_PATH]).toContain("%%metro title: My pipeline\n");
    expect(after["nextflow.config"]).toBe(
      "manifest {\n    name = 'My pipeline'\n    diagram = 'docs/images/metro_map.svg'\n}\n",
    );
    const undone = applyPatches(new Map(Object.entries(after)), result.inverse);
    for (const [path, text] of undone.files)
      if (text !== null) expect(text).toBe(before[path]);
    // the same title as manifest.name changes only the diagram; a regenerated map keeps the title
    const same = accepted(await stateFor(files), {
      kind: "addMetroMap",
      title: " pipe ",
    });
    expect(same.files.find((f) => f.path === "nextflow.config")?.text).toBe(
      "manifest {\n    name = 'pipe'\n    diagram = 'docs/images/metro_map.svg'\n}\n",
    );
  });

  it("F-712 step 5 FI-50: a title with no manifest.name writes one, into an existing manifest, a config without one, or a new config", async () => {
    const run = async (config: Record<string, string>) => {
      const state = await stateFor({ "main.nf": MAIN, ...config });
      commit(state, accepted(state, { kind: "addMetroMap", title: "It's" }));
      return texts(state)["nextflow.config"];
    };
    expect(
      await run({ "nextflow.config": "manifest {\n    version = '1'\n}\n" }),
    ).toContain("name = 'It\\'s'");
    expect(await run({ "nextflow.config": "process.cpus = 1\n" })).toMatch(
      /manifest \{[^}]*name = 'It\\'s'[^}]*diagram = 'docs\/images\/metro_map.svg'/,
    );
    expect(await run({})).toBe(
      "manifest {\n    name = 'It\\'s'\n    diagram = 'docs/images/metro_map.svg'\n}\n",
    );
  });

  it("F-607 FI-50: refused when it exists or there is no entry workflow", async () => {
    const state = await stateFor(files);
    commit(state, accepted(state, add));
    expect(refused(state, add).message).toContain(
      "assets/metro_map.mmd already exists.",
    );
    const none = await stateFor({ "main.nf": proc("A") });
    expect(refused(none, add).message).toContain(
      "The project has no entry workflow to draw.",
    );
    expect(refused(none, regenerate).code).toBe("not-found");
  });

  it("F-607 FI-52: regenerateMetroMap replaces a hand-edited map and is refused when up to date", async () => {
    const state = await stateFor(files);
    commit(state, accepted(state, add));
    const generated = texts(state)[METRO_MMD_PATH] as string;
    expect(refused(state, regenerate).message).toContain("already up to date");
    state.model.setFile(METRO_MMD_PATH, `${generated}%% mine\n`);
    const result = accepted(state, regenerate);
    commit(state, result);
    expect(texts(state)[METRO_MMD_PATH]).toBe(generated);
    const undone = applyPatches(
      new Map([[METRO_MMD_PATH, generated]]),
      result.inverse,
    );
    expect(undone.files.get(METRO_MMD_PATH)).toBe(`${generated}%% mine\n`);
  });
});

describe("F-723 F-727 building again over the map's settings", () => {
  const branching = `${proc("A")}\n${proc("B")}\n${proc("C")}\nworkflow {\n    a = A(channel.of(1))\n    B(a)\n    C(a)\n}\n`;
  const withMap = async () => {
    const state = await stateFor({ ...files, "main.nf": branching });
    commit(state, accepted(state, add));
    return state;
  };
  const mmd = (state: Awaited<ReturnType<typeof withMap>>) =>
    texts(state)[METRO_MMD_PATH] as string;

  it("F-723 FI-50: a title is cleaned like a line name, typed or read from manifest.name", async () => {
    const added = await stateFor(files);
    commit(added, accepted(added, { kind: "addMetroMap", title: "x\u0002y" }));
    expect(texts(added)[METRO_MMD_PATH]).toContain("%%metro title: x y\n");
    expect(texts(added)["nextflow.config"]).toContain("name = 'x y'");

    const read = await stateFor({
      ...files,
      "nextflow.config": "manifest {\n    name = 'p\\u0001q'\n}\n",
    });
    commit(read, accepted(read, add));
    expect(texts(read)[METRO_MMD_PATH]).toContain("%%metro title: p q\n");

    const bell = await stateFor({
      ...files,
      "nextflow.config": "manifest {\n    name = 'p\\u0007'\n}\n",
    });
    commit(bell, accepted(bell, add));
    expect(texts(bell)[METRO_MMD_PATH]).toContain("%%metro title: p\n");
  });

  it("F-723 step 5 FI-52: regenerating a hand-edited map keeps style, legend and lines", async () => {
    const state = await withMap();
    const plain = mmd(state);
    const customised = plain
      .replace(
        "\n%%metro line: main",
        "\n%%metro style: seqera\n%%metro legend: right\n%%metro line: main",
      )
      .replace("l2 | To C | #d95f02", "l2 | QC | #e7298a");
    state.model.setFile(METRO_MMD_PATH, `${customised}%% mine\n`);
    commit(state, accepted(state, regenerate));
    expect(mmd(state)).toBe(customised);
    expect(refused(state, regenerate).message).toContain("already up to date");
  });
});

describe("F-727 building again over ignored processes", () => {
  it("F-727 FI-52: every %%metro process_ignore: line is kept, in a built map and in one nf-builder didn't make", async () => {
    const lines =
      "%%metro process_ignore: ^B$\n%%metro process_ignore: MULTIQC\n";
    for (const map of [
      `%% Built by nf-builder from the entry workflow.\n${lines}graph LR\n    a[A]\n`,
      `${lines}graph LR\n    z[Z]\n`,
    ]) {
      const state = await stateFor({ ...files, [METRO_MMD_PATH]: map });
      commit(state, accepted(state, regenerate));
      const built = texts(state)[METRO_MMD_PATH] as string;
      expect(built).toContain(`${lines}graph LR\n`);
      expect(refused(state, regenerate).message).toContain(
        "already up to date",
      );
    }
  });
});

describe("F-724 replacing an imported map", () => {
  const SVG = "docs/images/metro_map.svg";
  const mine = {
    ...files,
    [METRO_MMD_PATH]: "%%metro title: mine\ngraph LR\n    a[A]\n",
  };

  it("F-724 step 3 FI-52: replaceSvg deletes only an SVG nf-builder didn't draw; without it the SVG isn't touched", async () => {
    const theirs = await stateFor({ ...mine, [SVG]: "<svg>mine</svg>\n" });
    const kept = accepted(theirs, regenerate);
    expect(kept.patches.map((p) => p.path)).toEqual([METRO_MMD_PATH]);
    const replaced = accepted(theirs, { ...regenerate, replaceSvg: true });
    expect(replaced.patches).toContainEqual({ kind: "delete", path: SVG });
    commit(theirs, replaced);
    expect(texts(theirs)[SVG]).toBeUndefined();

    const drawn = `<!-- nf-builder: rendered from ${METRO_MMD_PATH} sha256:${"0".repeat(64)} -->\n<svg/>\n`;
    for (const svg of [{ [SVG]: drawn }, {}] as Record<string, string>[]) {
      const state = await stateFor({ ...mine, ...svg });
      const result = accepted(state, { ...regenerate, replaceSvg: true });
      expect(result.patches.map((p) => p.path)).toEqual([METRO_MMD_PATH]);
    }
  });
});
