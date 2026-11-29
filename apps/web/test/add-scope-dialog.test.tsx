import type { ConfigSchema, ConfigSchemaNode } from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AddOptionDialog,
  AddScopeDialog,
  firstParagraph,
  firstSentence,
  matches,
  optionItems,
  scopeItems,
} from "../src/config/add-scope-dialog";

const node = (
  name: string,
  kind: ConfigSchemaNode["kind"],
  description: string,
  children: ConfigSchemaNode[] = [],
  path: string[] = [name],
): ConfigSchemaNode => ({
  kind,
  name,
  path,
  description,
  docsUrl: null,
  types: kind === "option" ? ["String"] : [],
  valueKind: kind === "option" ? "string" : null,
  children,
});
const schema: ConfigSchema = {
  version: "26.10",
  pluginsKey: "",
  forms: { scopes: [], maps: {} },
  scopes: [
    node(
      "docker",
      "scope",
      "The `docker` scope controls Docker.\n\nSecond paragraph.",
    ),
    node("process", "scope", "The `process` scope sets process defaults."),
    node("plugins", "dsl", "The `plugins` block declares plugins."),
    node("cleanup", "option", "Delete the work directory when done. Really."),
  ],
};

describe("F-601 add scope dialog", () => {
  it("F-601 FI-03: lists every catalogue scope with its first paragraph, the unscoped options in their own group, and marks scopes in use", () => {
    const { scopes, unscoped } = scopeItems(schema, new Set(["process"]));
    expect(scopes.map((s) => s.name)).toEqual(["docker", "process", "plugins"]);
    expect(unscoped.map((s) => s.name)).toEqual(["cleanup"]);
    expect(scopes[0]?.description).toBe("The `docker` scope controls Docker.");
    expect(scopes.map((s) => s.inUse)).toEqual([false, true, false]);
    const out = renderToStaticMarkup(
      <AddScopeDialog
        schema={schema}
        inUse={new Set(["process"])}
        onPick={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(out).toContain("In use");
    expect(out).toContain("docker");
    expect(out).toContain("Unscoped options");
    expect(out).toContain('aria-label="Filter scopes"');
  });

  it("F-601 FI-03: the filter matches name and description, ignoring case", () => {
    const { scopes } = scopeItems(schema, new Set());
    expect(scopes.filter((s) => matches(s, "DOCK")).map((s) => s.name)).toEqual(
      ["docker"],
    );
    expect(
      scopes.filter((s) => matches(s, "defaults")).map((s) => s.name),
    ).toEqual(["process"]);
    expect(scopes.filter((s) => matches(s, "")).length).toBe(3);
  });

  it("F-601 FI-03: Add option lists the scope's options not yet set, nested scopes flattened as dotted names, with the first sentence", () => {
    const wave = node("wave", "scope", "Wave.", [
      node(
        "enabled",
        "option",
        "Enable Wave. More text.",
        [],
        ["wave", "enabled"],
      ),
      node(
        "build",
        "scope",
        "Build.",
        [
          node(
            "repository",
            "option",
            "Where.",
            [],
            ["wave", "build", "repository"],
          ),
        ],
        ["wave", "build"],
      ),
    ]);
    const items = optionItems(wave, new Set(["enabled"]));
    expect(items.map((i) => i.name)).toEqual(["build.repository"]);
    expect(optionItems(wave, new Set()).map((i) => i.name)).toEqual([
      "enabled",
      "build.repository",
    ]);
    expect(optionItems(wave, new Set())[0]?.description).toBe("Enable Wave.");
    expect(firstSentence("One. Two.")).toBe("One.");
    expect(firstParagraph("A\nB\n\nC")).toBe("A B");
  });
});

describe("F-318 add option suggestions", () => {
  it("F-318 FI-02: Add option lists the pinned names first under Suggested, then All options", () => {
    const wave = node("manifest", "scope", "Manifest.", [
      node("author", "option", "The author.", [], ["manifest", "author"]),
      node("name", "option", "The name.", [], ["manifest", "name"]),
      node("version", "option", "The version.", [], ["manifest", "version"]),
    ]);
    const out = renderToStaticMarkup(
      <AddOptionDialog
        scope={wave}
        taken={new Set(["version"])}
        pinned={["name", "version", "description"]}
        onPick={() => undefined}
        onClose={() => undefined}
      />,
    );
    const at = (text: string) => out.indexOf(text);
    expect(at("Suggested")).toBeGreaterThan(-1);
    expect(at("Suggested")).toBeLessThan(at("All options"));
    expect(out.match(/config-pick-name">name</g)).toHaveLength(2);
    expect(at('config-pick-name">name<')).toBeLessThan(at("All options"));
    expect(at('config-pick-name">author<')).toBeGreaterThan(at("All options"));
    expect(out).not.toContain('config-pick-name">version<');
  });
});

describe("F-318 markdown in the pick lists", () => {
  it("F-318 FI-03: descriptions render inline code and https links, and no HTML from the catalogue", () => {
    const wave = node(
      "docker",
      "scope",
      "Controls `docker` runs, see [the docs](https://docs.seqera.io/x). <img src=x onerror=alert(1)> and [bad](javascript:alert(1)).",
    );
    const out = renderToStaticMarkup(
      <AddScopeDialog
        schema={{ ...schema, scopes: [wave] }}
        inUse={new Set()}
        onPick={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(out).toContain("<code>docker</code>");
    expect(out).toContain(
      '<a href="https://docs.seqera.io/x" target="_blank" rel="noopener noreferrer">the docs</a>',
    );
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img");
    expect(out).not.toContain('href="javascript');
    const option = node(
      "name",
      "option",
      "The `name` of it. More.",
      [],
      ["manifest", "name"],
    );
    const dialog = renderToStaticMarkup(
      <AddOptionDialog
        scope={node("manifest", "scope", "M.", [option])}
        taken={new Set()}
        onPick={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(dialog).toContain("<code>name</code>");
    expect(dialog).not.toContain("`name`");
  });
});
