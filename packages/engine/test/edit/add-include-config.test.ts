import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const files = {
  "main.nf": "workflow {\n}\n",
  "nextflow.config": "docker.enabled = false\n\nprocess {\n    cpus = 1\n}\n",
  "pipelines/p/conf/base.config": "process {\n    cpus = 2\n}\n",
  "pipelines/p/conf/modules.config": "process {\n    memory = 1.GB\n}\n",
  "pipelines/p/main.nf": "workflow {\n}\n",
};

describe("addIncludeConfig", () => {
  it("F-414 AR-21 AR-23: AddIncludeConfig appends `includeConfig '<source>'` after the last top-level statement (a blank line before the first, the next directly after it) and undoes to the exact bytes", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const first = accepted(state, {
      kind: "addIncludeConfig",
      path: "nextflow.config",
      source: "pipelines/p/conf/base.config",
    });
    commit(state, first);
    const second = accepted(state, {
      kind: "addIncludeConfig",
      path: "nextflow.config",
      source: "pipelines/p/conf/modules.config",
    });
    commit(state, second);
    expect(texts(state)["nextflow.config"]).toBe(
      "docker.enabled = false\n\nprocess {\n    cpus = 1\n}\n\nincludeConfig 'pipelines/p/conf/base.config'\nincludeConfig 'pipelines/p/conf/modules.config'\n",
    );
    expect(state.model.file("nextflow.config")?.source.problems).toEqual([]);
    let now = new Map(Object.entries(texts(state)));
    for (const r of [second, first]) now = applyPatches(now, r.inverse).files;
    expect(Object.fromEntries(now)).toEqual(before);
  });

  it("F-414 AR-21: AddIncludeConfig refuses a remote or interpolated source, a missing or non-config target and a target already included, and changes nothing", async () => {
    const state = await stateFor(files);
    commit(
      state,
      accepted(state, {
        kind: "addIncludeConfig",
        path: "nextflow.config",
        source: "pipelines/p/conf/base.config",
      }),
    );
    const before = texts(state);
    for (const [path, source] of [
      ["nextflow.config", "https://example.com/x.config"],
      ["nextflow.config", "${projectDir}/pipelines/p/conf/base.config"],
      ["nextflow.config", "/etc/x.config"],
      ["nextflow.config", "it's.config"],
      ["nextflow.config", ""],
      ["nextflow.config", "pipelines/p/conf/missing.config"],
      ["nextflow.config", "pipelines/p/main.nf"],
      ["nextflow.config", "./pipelines/p/conf/base.config"],
      ["main.nf", "pipelines/p/conf/modules.config"],
      ["absent.config", "pipelines/p/conf/modules.config"],
    ] as const) {
      const r = refused(state, { kind: "addIncludeConfig", path, source });
      expect(r.message.length, `${path} ${source}`).toBeGreaterThan(0);
    }
    expect(texts(state)).toEqual(before);
  });
});
