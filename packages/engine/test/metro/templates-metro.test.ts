import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import { metroMapText } from "../../src/metro/generate";
import { METRO_MMD_PATH } from "../../src/metro/paths";
import { loadTemplateSet, templateFiles } from "../../src/templates";
import { version } from "../edit/helpers";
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

/** The map with one line directive rewritten, as a hand edit would. */
const withLine = (text: string, id: string, rest: string): string =>
  text.replace(
    new RegExp(`^%%metro line: ${id} .*$`, "m"),
    `%%metro line: ${id} | ${rest}`,
  );
const withDirective = (text: string, directive: string): string =>
  text.replace("\n%%metro line:", `\n%%metro ${directive}\n%%metro line:`);

describe("F-723 oracle case maps", () => {
  it("F-723 step 6 F-727: maps built again over settings equal their goldens", async () => {
    const state = await createEditState(
      version,
      readTree(join(CASES, "f601-selectors")),
    );
    const plain = metroMapText(state) as string;
    const cases = {
      "f723-seqera": withDirective(
        withDirective(plain, "legend: right"),
        "style: seqera",
      ),
      "f723-lines": withLine(plain, "l2", 'QC "A" & <B> | #e7298a'),
      "f723-no-legend": withDirective(plain, "legend: none"),
    };
    for (const [id, edited] of Object.entries(cases)) {
      state.model.setFile(METRO_MMD_PATH, edited);
      await expect(metroMapText(state)).toMatchFileSnapshot(
        `./cases/${id}.mmd`,
      );
    }
  });

  it("F-723 step 6 F-727: a map with a waiting line equals its golden", async () => {
    const state = await createEditState(
      version,
      readTree(join(CASES, "f601-selectors")),
    );
    state.model.setFile(
      METRO_MMD_PATH,
      withLine(metroMapText(state) as string, "l2", "Upper case | #e7298a"),
    );
    const code = state.model.file("main.nf")?.source.text as string;
    state.model.setFile(
      "main.nf",
      code.replace("TWICE_B(loud)", "TWICE_B(channel.of('x'))"),
    );
    const text = metroMapText(state);
    expect(text).toContain(
      "%% line settings: twice_b | Upper case | #e7298a\n",
    );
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
          /^%% Built by nf-builder/,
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
