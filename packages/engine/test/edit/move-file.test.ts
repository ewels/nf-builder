import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const GREET =
  "nextflow.enable.types = true\n\ninclude { HELPER } from '../helper/main.nf'\n\nprocess GREET {\n    script:\n    'x'\n}\n";
const files = {
  "main.nf":
    "nextflow.enable.types = true\n\ninclude { GREET } from './modules/local/greet/main.nf'\n\nworkflow {\n    GREET()\n}\n",
  "modules/local/greet/main.nf": GREET,
  "modules/local/greet/meta.yml": "name: greet\n",
  "modules/local/helper/main.nf":
    "nextflow.enable.types = true\n\nprocess HELPER {\n    script:\n    'y'\n}\n",
};

describe("F-303 point 5 LA-12 MoveFile", () => {
  it("F-303 point 5 LA-12: moving a folder moves every file under it and rewrites the include sources of the includers and of the moved script", async () => {
    const state = await stateFor(files);
    const r = accepted(state, {
      kind: "moveFile",
      path: "modules/local/greet",
      newPath: "modules/local/say",
    });
    commit(state, r);
    const now = texts(state);
    expect(Object.keys(now).sort()).toEqual([
      "main.nf",
      "modules/local/helper/main.nf",
      "modules/local/say/main.nf",
      "modules/local/say/meta.yml",
    ]);
    expect(now["modules/local/say/meta.yml"]).toBe("name: greet\n");
    expect(now["main.nf"]).toContain("from './modules/local/say/main.nf'");
    expect(now["modules/local/say/main.nf"]).toBe(GREET);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-303 point 5: moving a script into another depth rewrites its own relative includes", async () => {
    const state = await stateFor(files);
    const r = accepted(state, {
      kind: "moveFile",
      path: "modules/local/greet/main.nf",
      newPath: "modules/local/deep/er/main.nf",
    });
    commit(state, r);
    expect(texts(state)["modules/local/deep/er/main.nf"]).toContain(
      "from '../../helper/main.nf'",
    );
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-303 AR-23: MoveFile's inverse restores the paths and the exact bytes", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const r = accepted(state, {
      kind: "moveFile",
      path: "modules/local/greet",
      newPath: "modules/local/say",
    });
    commit(state, r);
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(Object.fromEntries(back.files)).toEqual(before);
  });

  it("F-303 point 5: MoveFile refuses a missing path, an existing target, the same path, a move into itself and .nf-builder/", async () => {
    const state = await stateFor({
      ...files,
      ".nf-builder/layout.json": "{}\n",
    });
    const why = (path: string, newPath: string) => {
      const r = refused(state, { kind: "moveFile", path, newPath });
      expect(r.code).toBe(path === "nope" ? "not-found" : "invalid");
      return r.message;
    };
    expect(why("nope", "x")).toBe("There is no file or folder nope.");
    expect(why("main.nf", "modules/local/helper/main.nf")).toBe(
      "modules/local/helper/main.nf already exists.",
    );
    expect(why("main.nf", "main.nf")).toBe("main.nf is already there.");
    expect(why("modules/local", "modules/local/x")).toBe(
      "modules/local can't move into itself.",
    );
    expect(why("main.nf", ".nf-builder/main.nf")).toContain(".nf-builder/");
    expect(why(".nf-builder/layout.json", "layout.json")).toContain(
      ".nf-builder/",
    );
  });

  it("F-313 ADR-0055: moving the root main.nf, a registry module folder or a path inside one is refused; deleting the whole registry folder is not (F-506: one file inside is)", async () => {
    const state = await stateFor({
      "main.nf":
        "nextflow.enable.types = true\n\ninclude { FASTQC } from 'nf-core/fastqc'\n\nworkflow {\n    FASTQC()\n}\n",
      "modules/nf-core/fastqc/main.nf":
        "nextflow.enable.types = true\n\nprocess FASTQC {\n    script:\n    'x'\n}\n",
      "modules/nf-core/fastqc/meta.yml": "name: fastqc\n",
      "other.nf": "nextflow.enable.types = true\n",
    });
    const why = (path: string, newPath: string) =>
      refused(state, { kind: "moveFile", path, newPath }).message;
    expect(why("main.nf", "flows/main.nf")).toBe(
      "main.nf holds the pipeline's entry workflow.",
    );
    expect(why("modules/nf-core/fastqc", "modules/nf-core/fqc")).toContain(
      "registry module nf-core/fastqc",
    );
    expect(
      why("modules/nf-core/fastqc/meta.yml", "modules/nf-core/fastqc/m.yml"),
    ).toContain("registry module nf-core/fastqc");
    expect(why("modules/nf-core", "vendor")).toContain("registry module");
    expect(
      accepted(state, { kind: "deleteFile", path: "modules/nf-core/fastqc" })
        .patches,
    ).toHaveLength(2);
    expect(
      refused(state, {
        kind: "deleteFile",
        path: "modules/nf-core/fastqc/meta.yml",
      }).code,
    ).toBe("registry-read-only");
  });
});

describe("F-313 step 1 UX-16 MoveFile from the Files view", () => {
  const hello = {
    "main.nf":
      "nextflow.enable.types = true\n\ninclude { SAY_HELLO } from './modules/local/say_hello/main.nf'\n\nworkflow {\n    SAY_HELLO()\n}\n",
    "modules/local/say_hello/main.nf":
      "nextflow.enable.types = true\n\nprocess SAY_HELLO {\n    script:\n    'x'\n}\n",
  };

  it("F-313 step 1 UX-16: renaming modules/local/say_hello/main.nf to hello.nf rewrites the include in main.nf; the model has no new diagnostics", async () => {
    const state = await stateFor(hello);
    commit(
      state,
      accepted(state, {
        kind: "moveFile",
        path: "modules/local/say_hello/main.nf",
        newPath: "modules/local/say_hello/hello.nf",
      }),
    );
    expect(texts(state)["main.nf"]).toContain(
      "from './modules/local/say_hello/hello.nf'",
    );
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-313 step 1: moving it into modules/greetings/ rewrites the include; the model has no new diagnostics", async () => {
    const state = await stateFor(hello);
    commit(
      state,
      accepted(state, {
        kind: "moveFile",
        path: "modules/local/say_hello/main.nf",
        newPath: "modules/greetings/hello.nf",
      }),
    );
    expect(texts(state)["main.nf"]).toContain(
      "from './modules/greetings/hello.nf'",
    );
    expect(state.model.diagnostics()).toEqual([]);
  });

  const config = {
    "main.nf": "workflow {\n}\n",
    "nextflow.config": "includeConfig 'conf/base.config'\n",
    "conf/base.config": "includeConfig 'other.config'\nprocess.cpus = 2\n",
    "conf/other.config": "process.memory = '1 GB'\n",
  };

  it("F-313: moving conf/base.config rewrites includeConfig in nextflow.config and the relative includes inside it", async () => {
    const state = await stateFor(config);
    commit(
      state,
      accepted(state, {
        kind: "moveFile",
        path: "conf/base.config",
        newPath: "base.config",
      }),
    );
    const now = texts(state);
    expect(now["nextflow.config"]).toBe("includeConfig 'base.config'\n");
    expect(now["base.config"]).toBe(
      "includeConfig 'conf/other.config'\nprocess.cpus = 2\n",
    );
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-313: moving the folder holding both configs keeps the inner include as it was", async () => {
    const state = await stateFor(config);
    commit(
      state,
      accepted(state, { kind: "moveFile", path: "conf", newPath: "config" }),
    );
    const now = texts(state);
    expect(now["nextflow.config"]).toBe("includeConfig 'config/base.config'\n");
    expect(now["config/base.config"]).toBe(
      "includeConfig 'other.config'\nprocess.cpus = 2\n",
    );
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-313: a ${projectDir} include of a moved file refuses, naming the includer", async () => {
    const state = await stateFor({
      ...config,
      "nextflow.config": 'includeConfig "${projectDir}/conf/base.config"\n',
    });
    const r = refused(state, {
      kind: "moveFile",
      path: "conf/base.config",
      newPath: "base.config",
    });
    expect(r.message).toBe(
      "nextflow.config includes conf/base.config through an expression nf-builder can't rewrite. Edit it in the Code view first.",
    );
  });
});

describe("F-313 UX-16 registry includes and config include forms", () => {
  const module =
    "nextflow.enable.types = true\n\nprocess FASTQC {\n    script:\n    'x'\n}\n";
  const registry = {
    "main.nf": "workflow {\n}\n",
    "flows/a.nf":
      "nextflow.enable.types = true\n\ninclude { FASTQC } from 'nf-core/fastqc'\n\nworkflow A {\n    FASTQC()\n}\n",
    "modules/nf-core/fastqc/main.nf": module,
    "modules/nf-core/fastqc/meta.yml": "name: fastqc\n",
  };

  it("F-313 ADR-0075 UX-16: a script moved within the same registry base keeps its registry include as written", async () => {
    const state = await stateFor(registry);
    const r = accepted(state, {
      kind: "moveFile",
      path: "flows/a.nf",
      newPath: "pipelines/deep/a.nf",
    });
    commit(state, r);
    expect(texts(state)["pipelines/deep/a.nf"]).toBe(registry["flows/a.nf"]);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-313 ADR-0075 UX-16: a script moved where its registry reference would resolve elsewhere is refused, naming the file", async () => {
    const state = await stateFor(registry);
    const r = refused(state, {
      kind: "moveFile",
      path: "flows/a.nf",
      newPath: "modules/x/a.nf",
    });
    expect(r.message).toContain("flows/a.nf");
    expect(r.message).toContain("nf-core/fastqc");
  });

  it("F-313 ADR-0075: nothing can move into a registry module folder", async () => {
    const state = await stateFor(registry);
    const r = refused(state, {
      kind: "moveFile",
      path: "flows/a.nf",
      newPath: "modules/nf-core/fastqc/a.nf",
    });
    expect(r.message).toContain("registry module nf-core/fastqc");
  });

  const config = (source: string) => ({
    "main.nf": "workflow {\n}\n",
    "nextflow.config": `includeConfig ${source}\n`,
    "conf/base.config": "process.cpus = 2\n",
  });
  const moved = async (source: string) => {
    const state = await stateFor(config(source));
    commit(
      state,
      accepted(state, {
        kind: "moveFile",
        path: "conf/base.config",
        newPath: "base.config",
      }),
    );
    expect(state.model.diagnostics()).toEqual([]);
    return texts(state)["nextflow.config"];
  };

  it("F-313 FI-05: a parenthesised includeConfig source is rewritten inside its parentheses", async () => {
    expect(await moved("('conf/base.config')")).toBe(
      "includeConfig ('base.config')\n",
    );
  });

  it("F-313 FI-05: a file: source keeps its scheme", async () => {
    expect(await moved("'file:conf/base.config'")).toBe(
      "includeConfig 'file:base.config'\n",
    );
    expect(await moved("'file://conf/base.config'")).toBe(
      "includeConfig 'file://base.config'\n",
    );
  });

  it("F-313 FI-05: a ${baseDir} or parenthesised ${projectDir} include of a moved file refuses, naming the includer", async () => {
    for (const source of [
      '"${baseDir}/conf/base.config"',
      '("${projectDir}/conf/base.config")',
    ]) {
      const state = await stateFor(config(source));
      expect(
        refused(state, {
          kind: "moveFile",
          path: "conf/base.config",
          newPath: "base.config",
        }).message,
      ).toContain(
        "nextflow.config includes conf/base.config through an expression",
      );
    }
  });
});
