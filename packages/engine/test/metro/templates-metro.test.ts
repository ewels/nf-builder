import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import { metroMapText } from "../../src/metro/generate";
import { METRO_MMD_PATH } from "../../src/metro/paths";
import { loadTemplateSet, templateFiles } from "../../src/templates";
import { accepted, version } from "../edit/helpers";
import { readTree } from "../model/read-tree";

describe("F-607 template maps", () => {
  it("F-607 step 4: each template's generated map equals its golden in test/metro/templates/ (the oracle validates them)", async () => {
    const set = await loadTemplateSet(version);
    for (const t of [set.blank, ...set.templates]) {
      const files = await templateFiles(version, t.id);
      const state = await createEditState(version, files);
      const text = metroMapText(state);
      expect(text, t.id).not.toBeNull();
      await expect(text).toMatchFileSnapshot(`./templates/${t.id}.mmd`);
    }
  });
});

describe("F-607 oracle fixtures", () => {
  it("F-607 step 4: every template, blank included, has a metro fixture for the oracle", async () => {
    const set = await loadTemplateSet(version);
    const manifest = JSON.parse(
      readFileSync(new URL("./fixtures.json", import.meta.url), "utf8"),
    ) as { fixtures: { id: string; mmd: string }[] };
    const ids = new Set(manifest.fixtures.map((f) => f.id));
    for (const t of [set.blank, ...set.templates]) {
      expect(ids.has(t.id), `no fixture for ${t.id}`).toBe(true);
      expect(manifest.fixtures.find((f) => f.id === t.id)?.mmd, t.id).toBe(
        `templates/${t.id}.mmd`,
      );
    }
  });
});

const CASES = fileURLToPath(
  new URL("../../../../tools/oracle/cases/", import.meta.url),
);

describe("F-607 oracle case maps", () => {
  it("F-607 step 4: maps generated from oracle case trees with named subworkflows and branches equal their goldens (sections and extra lines are validated by the oracle)", async () => {
    for (const id of ["f601-selectors", "f205-canvas"]) {
      const state = await createEditState(version, readTree(join(CASES, id)));
      const text = metroMapText(state);
      expect(text, id).not.toBeNull();
      await expect(text).toMatchFileSnapshot(`./cases/${id}.mmd`);
    }
  });
});

describe("F-723 oracle case maps", () => {
  it("F-723 step 6: maps with settings equal their goldens", async () => {
    const state = await createEditState(
      version,
      readTree(join(CASES, "f205-canvas")),
    );
    state.model.setFile(METRO_MMD_PATH, metroMapText(state) as string);
    const cases = {
      "f723-seqera": { style: "seqera", legend: "right" },
      "f723-lines": {
        line: { id: "l2", name: 'QC "A" & <B>', colour: "#e7298a" },
      },
      "f723-no-legend": { legend: "none" },
    } as const;
    for (const [id, change] of Object.entries(cases)) {
      const result = accepted(state, { kind: "updateMetroMap", ...change });
      const text = result.files.find((f) => f.path === METRO_MMD_PATH)?.text;
      await expect(text).toMatchFileSnapshot(`./cases/${id}.mmd`);
    }
  });

  it("F-723 step 6: a map with a waiting line equals its golden", async () => {
    const state = await createEditState(
      version,
      readTree(join(CASES, "f205-canvas")),
    );
    state.model.setFile(METRO_MMD_PATH, metroMapText(state) as string);
    const changed = accepted(state, {
      kind: "updateMetroMap",
      line: { id: "l2", name: "Upper case", colour: "#e7298a" },
    });
    state.model.setFile(
      METRO_MMD_PATH,
      changed.files.find((f) => f.path === METRO_MMD_PATH)?.text as string,
    );
    const code = state.model.file("main.nf")?.source.text as string;
    state.model.setFile(
      "main.nf",
      code.replace("UPPER(record(input: shouted))", "UPPER()"),
    );
    const text = metroMapText(state);
    expect(text).toContain("%% line settings: upper | Upper case | #e7298a\n");
    await expect(text).toMatchFileSnapshot("./cases/f723-waiting.mmd");
  });
});

describe("F-607 templateFiles with metroMap", () => {
  it("F-607 step 1 FI-53 FI-54: templateFiles with metroMap adds assets/metro_map.mmd, sets manifest.diagram = 'docs/images/metro_map.svg' in the manifest block and embeds the SVG in README.md; without it the files are the template's", async () => {
    for (const id of ["@blank", "hello-world", "samplesheet-multiqc"]) {
      const plain = await templateFiles(version, id);
      for (const publishDocs of [false, true]) {
        const base = await templateFiles(version, id, undefined, {
          publishDocs,
        });
        const withMap = await templateFiles(version, id, undefined, {
          publishDocs,
          metroMap: true,
        });
        const text = (files: typeof withMap, path: string) =>
          files.find((f) => f.path === path)?.text;
        expect(withMap.map((f) => f.path)).toEqual(
          [...base.map((f) => f.path), "assets/metro_map.mmd"].sort(),
        );
        expect(text(withMap, "assets/metro_map.mmd")).toMatch(
          /^%% Generated by nf-builder/,
        );
        expect(text(withMap, "nextflow.config")).toMatch(
          /manifest \{[^}]*diagram = 'docs\/images\/metro_map\.svg'/,
        );
        expect(text(withMap, "README.md")).toContain(
          "![Metro map of the pipeline](docs/images/metro_map.svg)",
        );
        // the other files are untouched
        for (const f of base)
          if (!["README.md", "nextflow.config"].includes(f.path))
            expect(text(withMap, f.path)).toBe(f.text);
      }
      expect(
        await templateFiles(version, id, undefined, { metroMap: false }),
      ).toEqual(plain);
    }
  });
});
