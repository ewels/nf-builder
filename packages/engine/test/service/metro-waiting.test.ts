// A customised line whose last station loses every edge waits in the map and comes back with it (F-723, FI-51, FI-52).
import type { PortRef } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { createEngineService, type EngineRefusal } from "../../src";
import { installedPackVersions } from "../../src/packs";
import { port, stateFor } from "../edit/helpers";
import { lineRows, proc } from "../metro/project";

const version = installedPackVersions()[0] as string;
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};
const MMD = "assets/metro_map.mmd";
const target = { path: "main.nf", workflow: null };
const procs = ["A", "B", "C", "D", "E"].map(proc).join("\n");
/** main runs A, B, E; l2 ends at C and l3 at D. */
const main = (c = "C(a)", d = "D(a)") =>
  `${procs}\nworkflow {\n    a = A(channel.of(1))\n    b = B(a)\n    E(b)\n    ${c}\n    ${d}\n}\n`;

const waiting = (text: string): string[] =>
  [...text.matchAll(/^%% line settings: (.*)$/gm)].map((m) => m[1] as string);

async function opened() {
  const service = createEngineService();
  await service.open({
    version,
    files: [{ path: "main.nf", text: main() }],
  });
  const rev = async () => must(await service.metroPreview()).revision;
  const apply = async (command: Parameters<typeof service.apply>[0]) =>
    must(await service.apply(command, await rev()));
  const mmd = async () => (await service.readFile(MMD)) as string;
  const write = async (path: string, text: string) =>
    apply({ kind: "replaceFileText", path, text });
  /** A change of the code, then Build from workflow when it changes the map. */
  const code = async (text: string) => {
    await write("main.nf", text);
    const preview = must(await service.metroPreview());
    if (preview.generated !== preview.current)
      await apply({ kind: "regenerateMetroMap" });
  };
  await apply({ kind: "addMetroMap" });
  return {
    service,
    apply,
    mmd,
    code,
    /** A line renamed or recoloured by hand. */
    line: async (id: string, change: { name?: string; colour?: string }) => {
      const text = await mmd();
      const row = new RegExp(`^%%metro line: ${id} \\| (.*) \\| (.*)$`, "m");
      await write(
        MMD,
        text.replace(
          row,
          (_, name: string, colour: string) =>
            `%%metro line: ${id} | ${change.name ?? name} | ${change.colour ?? colour}`,
        ),
      );
    },
    rows: async () => lineRows(await mmd()),
    undo: async () => must(await service.undo(await rev())),
    redo: async () => must(await service.redo(await rev())),
  };
}

/** The input port of the call to `name`, and the output of `a`. */
async function ports(name: "C" | "D"): Promise<{ to: PortRef; from: PortRef }> {
  const state = await stateFor({ "main.nf": main() });
  return {
    to: port(state, `${name}@1`, "x"),
    from: port(state, "a", "out"),
  };
}

const PINK = "#e7298a";
const BROWN = "#a6761d";

describe("F-723 settings of a disconnected line", () => {
  it.each([
    ["renamed", { name: "QC" }, "l2 | QC | #d95f02", "c | QC | #d95f02"],
    ["recoloured", { colour: PINK }, `l2 | To C | ${PINK}`, `c |  | ${PINK}`],
    [
      "renamed and recoloured",
      { name: "QC", colour: PINK },
      `l2 | QC | ${PINK}`,
      `c | QC | ${PINK}`,
    ],
  ])(
    "F-723 FI-51: disconnecting and connecting a %s line gives back its settings, one undo step each",
    async (_what, change, row, comment) => {
      const s = await opened();
      await s.line("l2", change);
      const custom = await s.mmd();
      expect(await s.rows()).toContain(row);
      const { from, to } = await ports("C");
      await s.apply({ kind: "disconnect", target, port: to });
      // the map stays as it is until it is built again
      expect(await s.mmd()).toBe(custom);
      await s.apply({ kind: "regenerateMetroMap" });
      const cut = await s.mmd();
      expect(cut).not.toContain("a -->|l2| c");
      expect(waiting(cut)).toEqual([comment]);
      await s.apply({ kind: "connect", target, from, to });
      await s.apply({ kind: "regenerateMetroMap" });
      expect(await s.mmd()).toBe(custom);
      await s.undo();
      expect(await s.mmd()).toBe(cut);
      await s.redo();
      expect(await s.mmd()).toBe(custom);
    },
  );

  it("F-723 FI-52: C() in the code and back, with other settings and Regenerate keeping the waiting line", async () => {
    const s = await opened();
    await s.line("l2", { name: "QC", colour: PINK });
    await s.code(main("C()"));
    const cut = await s.mmd();
    expect(waiting(cut)).toEqual([`c | QC | ${PINK}`]);
    // a new line doesn't take the waiting colour
    expect(cut).not.toContain(`| To D | ${PINK}`);
    await s.apply({
      kind: "replaceFileText",
      path: MMD,
      text: cut.replace(
        "%%metro line:",
        "%%metro style: seqera\n%%metro line:",
      ),
    });
    expect(waiting(await s.mmd())).toEqual([`c | QC | ${PINK}`]);
    await s.code(main("C()", "D(b)"));
    expect(waiting(await s.mmd())).toEqual([`c | QC | ${PINK}`]);
    await s.code(`${await s.service.readFile("main.nf")}// more\n`);
    await s.code(main());
    expect(await s.rows()).toContain(`l2 | QC | ${PINK}`);
    expect(waiting(await s.mmd())).toEqual([]);
  });

  it("F-723 FI-51: two lines wait at once and come back one at a time", async () => {
    const s = await opened();
    await s.line("l2", { name: "QC", colour: PINK });
    await s.line("l3", { name: "Reports", colour: BROWN });
    await s.code(main("C()", "D()"));
    expect(waiting(await s.mmd())).toEqual([
      `c | QC | ${PINK}`,
      `d | Reports | ${BROWN}`,
    ]);
    await s.code(main("C()"));
    expect(waiting(await s.mmd())).toEqual([`c | QC | ${PINK}`]);
    expect(await s.rows()).toContain(`l2 | Reports | ${BROWN}`);
    await s.code(main());
    expect((await s.rows()).slice(1)).toEqual([
      `l2 | QC | ${PINK}`,
      `l3 | Reports | ${BROWN}`,
    ]);
    await s.undo();
    expect(waiting(await s.mmd())).toEqual([`c | QC | ${PINK}`]);
    // the change of the code, then the building before it
    await s.undo();
    await s.undo();
    expect(waiting(await s.mmd())).toHaveLength(2);
  });

  it("F-723 FI-51: a waiting line goes when its station does", async () => {
    const s = await opened();
    await s.line("l2", { name: "QC", colour: PINK });
    await s.code(main("C()"));
    await s.code(main(""));
    expect(await s.mmd()).not.toContain("QC");
    await s.undo();
    expect(waiting(await s.mmd())).toEqual([`c | QC | ${PINK}`]);
    await s.redo();
    await s.code(main());
    expect(await s.rows()).toContain("l2 | To C | #d95f02");
  });

  it("F-723 FI-51: main cut off waits too, rather than moving to another branch", async () => {
    const s = await opened();
    await s.line("main", { name: "Reads" });
    await s.code(main().replace("E(b)", "E()"));
    expect(waiting(await s.mmd())).toEqual(["e | Reads | #4f7cff"]);
    expect((await s.rows()).join()).not.toContain("Reads");
    await s.code(main());
    expect(await s.rows()).toContain("main | Reads | #4f7cff");
  });
});
