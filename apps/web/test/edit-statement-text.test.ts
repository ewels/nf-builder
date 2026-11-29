import { createEngineService, installedPackVersions } from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import { createCanvasStore } from "../src/canvas/canvas-store";

const MAIN = `nextflow.enable.types = true

workflow {
    channel.of(1, 2).map { n -> n }.view()
}
`;
const CHAIN = "main.nf#/.map@1";

async function setup() {
  const service = createEngineService();
  const store = createCanvasStore(() => service);
  await store.getState().open({
    version: installedPackVersions()[0] as string,
    files: [{ path: "main.nf", text: MAIN }],
  });
  await store.getState().select(CHAIN);
  const at = {
    kind: "statement",
    target: { path: "main.nf", workflow: null },
    node: CHAIN,
  } as const;
  return { service, store, at };
}

describe("F-305 editDeclarationText for a chain", () => {
  it("F-305 UX-44: after a Code tab edit that changes the first operator the renamed chain node is selected again", async () => {
    const { service, store, at } = await setup();
    const text = "channel.of(1, 2).filter { n -> n > 1 }.view()";
    const parsed = await service.parseDeclaration({ at, text });
    if (!("form" in parsed)) throw new Error("no parse");
    const outcome = await store.getState().editDeclarationText({
      at,
      revision: store.getState().summary?.revision ?? 0,
      text,
      name: "",
      node: CHAIN,
      title: "Edit operator chain",
      form: parsed.form,
    });
    expect(outcome).toEqual({ ok: true, node: "main.nf#/.filter@1" });
    expect(store.getState().selected).toBe("main.nf#/.filter@1");
    expect(await service.readFile("main.nf")).toContain(
      ".filter { n -> n > 1 }",
    );
    expect(store.getState().history.undo).toBe("Edit operator chain");
  });
});
