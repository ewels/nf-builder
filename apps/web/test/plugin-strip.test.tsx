// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  flashPlugin,
  PluginStrip,
  pluginFlash,
} from "../src/canvas/plugin-strip";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const nfSchema = { id: "nf-schema", version: "3.1.0", range };

describe("F-319 plugin strip", () => {
  afterEach(() => vi.useRealTimers());

  it("F-319 IO-33: one chip per declared plugin as id@version, nothing with none", () => {
    expect(
      renderToStaticMarkup(
        <PluginStrip
          declared={[nfSchema, { id: "nf-prov", version: null, range }]}
          fresh={null}
          onOpen={() => undefined}
        />,
      ),
    ).toMatch(/nf-schema@3\.1\.0.*nf-prov</s);
    expect(
      renderToStaticMarkup(
        <PluginStrip declared={[]} fresh={null} onOpen={() => undefined} />,
      ),
    ).toBe("");
  });

  it("F-319 IO-33: a chip opens nextflow.config", () => {
    const host = document.createElement("div");
    document.body.append(host);
    let opened = 0;
    act(() =>
      createRoot(host).render(
        <PluginStrip
          declared={[nfSchema]}
          fresh={null}
          onOpen={() => opened++}
        />,
      ),
    );
    const chip = host.querySelector("button");
    expect(chip?.textContent).toBe("nf-schema@3.1.0");
    // F-319 UX-21: the name says what it does and still contains the visible text
    expect(chip?.getAttribute("aria-label")).toBe(
      "nf-schema@3.1.0, opens the configuration",
    );
    act(() => chip?.click());
    expect(opened).toBe(1);
  });

  it("F-319 UX-15: the plugin just added is marked data-new, then unmarked after 3 s", () => {
    expect(
      renderToStaticMarkup(
        <PluginStrip
          declared={[nfSchema]}
          fresh="nf-schema"
          onOpen={() => undefined}
        />,
      ),
    ).toContain("data-new");
    vi.useFakeTimers();
    flashPlugin("nf-schema");
    expect(pluginFlash.getState().id).toBe("nf-schema");
    vi.advanceTimersByTime(3000);
    expect(pluginFlash.getState().id).toBeNull();
  });
});
