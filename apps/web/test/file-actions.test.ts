import type { FileTreeRow } from "@nf-builder/engine";
import { describe, expect, it, vi } from "vitest";
import { fileActionsFor } from "../src/files/file-actions";
import type { MenuAction } from "../src/ui/context-menu";

const row = (path: string, over: Partial<FileTreeRow> = {}): FileTreeRow => ({
  path,
  name: path.slice(path.lastIndexOf("/") + 1),
  kind: "file",
  level: 1,
  setSize: 1,
  posInSet: 1,
  parent: null,
  expanded: null,
  language: null,
  registry: null,
  problems: 0,
  failed: false,
  readOnly: null,
  ...over,
});
const registry = [{ path: "modules/nf-core/fastqc", module: "nf-core/fastqc" }];
const run = () => ({ rename: vi.fn(), move: vi.fn(), remove: vi.fn() });
const actions = (r: FileTreeRow, over: { readOnly?: boolean } = {}) => {
  const handlers = run();
  return {
    handlers,
    items: fileActionsFor(r, {
      readOnly: false,
      registry,
      run: handlers,
      ...over,
    }),
  };
};
const byId = (items: readonly MenuAction[], id: string): MenuAction =>
  items.find((i) => i.id === id) as MenuAction;

describe("F-313 file actions", () => {
  it("F-313 UX-26: rows list Rename…, Move to…, Delete, with their keys, and each runs its handler on the row's path", () => {
    const { items, handlers } = actions(row("modules/local/a/main.nf"));
    expect(items.map((i) => i.label)).toEqual([
      "Rename…",
      "Move to…",
      "Delete",
    ]);
    expect(byId(items, "rename").shortcut).toBe("F2");
    expect(byId(items, "delete").shortcut).toBe("Delete");
    expect(items.every((i) => !i.disabled)).toBe(true);
    expect(byId(items, "delete").removes).toBe(true);
    for (const i of items) i.run();
    expect(handlers.rename).toHaveBeenCalledWith("modules/local/a/main.nf");
    expect(handlers.move).toHaveBeenCalledWith("modules/local/a/main.nf");
    expect(handlers.remove).toHaveBeenCalledWith("modules/local/a/main.nf");
  });

  it("F-313 ADR-0055 UX-26: .nf-builder/ rows and the root main.nf show all three disabled with the reason", () => {
    for (const path of [".nf-builder", ".nf-builder/layout.json", "main.nf"]) {
      const { items } = actions(row(path));
      expect(items.map((i) => typeof i.disabled)).toEqual([
        "string",
        "string",
        "string",
      ]);
    }
    expect(byId(actions(row("main.nf")).items, "rename").disabled).toBe(
      "main.nf holds the pipeline's entry workflow.",
    );
  });

  it("F-313 UX-26: registry folder contents disable Rename and Move but not Delete", () => {
    const { items } = actions(row("modules/nf-core/fastqc/main.nf"));
    expect(byId(items, "rename").disabled).toContain("nf-core/fastqc");
    expect(byId(items, "move").disabled).toContain("nf-core/fastqc");
    expect(byId(items, "delete").disabled ?? null).toBeNull();
    expect(
      byId(
        actions(row("modules/nf-core/fastqc", { kind: "folder" })).items,
        "rename",
      ).disabled,
    ).toContain("registry module");
  });

  it("F-313 ADR-0056: nothing is offered read-only", () => {
    expect(actions(row("a.nf"), { readOnly: true }).items).toEqual([]);
  });
});
