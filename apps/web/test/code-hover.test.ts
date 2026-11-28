import type { HoverEntry, HoverResult } from "@nf-builder/engine";
import { describe, expect, it, vi } from "vitest";

const registerHoverProvider = vi.fn(() => ({ dispose: () => undefined }));
vi.mock("../src/code/monaco", () => ({
  NEXTFLOW_LANGUAGE_ID: "nextflow",
  monaco: { languages: { registerHoverProvider } },
}));

const { hoverMarkdown, hoverTarget, registerNextflowHover } = await import(
  "../src/code/hover"
);

const uri = (scheme: string, path: string) => ({ scheme, path });

const ENTRY: HoverEntry = {
  title: "tag",
  kind: "directive",
  signatures: ["tag(value: String)", "tag(a: Map<String, ?>)"],
  description: "Associates a tag.\n\n[Read more](https://docs.seqera.io/x)",
  deprecated: false,
};

const RESULT: HoverResult = { start: 4, end: 7, entries: [ENTRY] };

describe("F-317 hover provider", () => {
  it("F-317: `hoverTarget` maps nf-builder, nf-builder-popup and nf-builder-popup-file URIs; other schemes give null", () => {
    expect(hoverTarget(uri("nf-builder", "/main.nf"))).toEqual({
      path: "main.nf",
      scope: "file",
    });
    expect(hoverTarget(uri("nf-builder-popup", "/modules/a/main.nf"))).toEqual({
      path: "modules/a/main.nf",
      scope: "declaration",
    });
    expect(hoverTarget(uri("nf-builder-popup-file", "/main.nf"))).toEqual({
      path: "main.nf",
      scope: "file",
    });
    expect(hoverTarget(uri("inmemory", "/main.nf"))).toBeNull();
  });

  it("F-317 UX-43: `hoverMarkdown` gives one fenced nextflow block per signature, then the description, untrusted", () => {
    const [md, ...rest] = hoverMarkdown(RESULT);
    expect(rest).toEqual([]);
    expect(md?.value).toBe(
      "```nextflow\ntag(value: String)\n```\n```nextflow\ntag(a: Map<String, ?>)\n```\n\nAssociates a tag.\n\n[Read more](https://docs.seqera.io/x)",
    );
    expect(md?.isTrusted).toBe(false);
    expect(md?.supportHtml).toBeFalsy();
    const deprecated = hoverMarkdown({
      ...RESULT,
      entries: [{ ...ENTRY, deprecated: true }],
    });
    expect(deprecated[0]?.value).toContain("Deprecated.");
  });

  it("F-317: entries with no signature get their title as the block, and several entries are titled", () => {
    const [a, b] = hoverMarkdown({
      start: 0,
      end: 1,
      entries: [
        {
          ...ENTRY,
          title: "Channel.collect",
          signatures: [],
        },
        {
          ...ENTRY,
          title: "Iterable.collect",
          signatures: [],
        },
      ],
    });
    expect(a?.value.startsWith("```nextflow\nChannel.collect\n```")).toBe(true);
    expect(b?.value.startsWith("```nextflow\nIterable.collect\n```")).toBe(
      true,
    );
  });

  it("F-317: a cancelled request or a changed model version returns null", async () => {
    const hover = vi.fn(async () => RESULT);
    registerNextflowHover(() => ({ hover }));
    expect(registerHoverProvider).toHaveBeenCalledWith(
      "nextflow",
      expect.anything(),
    );
    const provider = (
      registerHoverProvider.mock.calls[0] as unknown as [
        string,
        {
          provideHover: (
            model: unknown,
            position: unknown,
            token: unknown,
          ) => Promise<{ range: unknown; contents: unknown[] } | null>;
        },
      ]
    )[1];
    let version = 1;
    const model = {
      uri: uri("nf-builder-popup", "/main.nf"),
      getValue: () => "process P {\n}",
      getVersionId: () => version,
      isDisposed: () => false,
      getOffsetAt: () => 5,
      getPositionAt: (o: number) => ({ lineNumber: 1, column: o + 1 }),
    };
    const live = { isCancellationRequested: false };
    const found = await provider.provideHover(model, {}, live);
    expect(hover).toHaveBeenCalledWith({
      path: "main.nf",
      text: "process P {\n}",
      offset: 5,
      scope: "declaration",
    });
    expect(found?.range).toEqual({
      startLineNumber: 1,
      startColumn: 5,
      endLineNumber: 1,
      endColumn: 8,
    });
    expect(found?.contents).toHaveLength(1);

    expect(
      await provider.provideHover(model, {}, { isCancellationRequested: true }),
    ).toBeNull();
    hover.mockImplementationOnce(async () => {
      version = 2;
      return RESULT;
    });
    expect(await provider.provideHover(model, {}, live)).toBeNull();
    expect(
      await provider.provideHover(
        { ...model, uri: uri("inmemory", "/x") },
        {},
        live,
      ),
    ).toBeNull();
    hover.mockRejectedValueOnce(new Error("worker gone"));
    expect(await provider.provideHover(model, {}, live)).toBeNull();
  });
});
