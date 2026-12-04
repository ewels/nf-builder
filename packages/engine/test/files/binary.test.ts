import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type EngineRefusal,
  type ProjectFiles,
} from "../../src";
import { fileTreeRows } from "../../src/files/tree";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 1, 2]);
const start = [
  { path: "main.nf", text: "workflow {\n}\n" },
  { path: "assets/logo.png", bytes: PNG },
  { path: "assets/img/b.png", bytes: PNG },
  { path: "assets/notes.txt", text: "n\n" },
];

const listed = (r: ProjectFiles | EngineRefusal): ProjectFiles => {
  if ("ok" in r) throw new Error(`refused: ${r.message}`);
  return r;
};
const opened = async () => {
  const service = createEngineService();
  const summary = await service.open({ version, files: start });
  return { service, summary };
};
const paths = async (service: ReturnType<typeof createEngineService>) =>
  listed(await service.listFiles()).files.map((f) => f.path);

describe("F-407 binary files in the engine (ADR 0089)", () => {
  it("F-407 FI-32: listFiles marks binary files, readFile returns null, readBytes returns the bytes", async () => {
    const { service, summary } = await opened();
    const png = summary.files.find((f) => f.path === "assets/logo.png");
    expect(png).toMatchObject({
      language: "text",
      status: "plain",
      problems: 0,
      binary: true,
      size: PNG.byteLength,
    });
    expect(summary.files.find((f) => f.path === "main.nf")?.binary).toBe(
      undefined,
    );
    expect(await service.readFile("assets/logo.png")).toBeNull();
    expect(await service.readBytes("assets/logo.png")).toEqual(PNG);
    // text files are read with readFile, not readBytes
    expect(await service.readBytes("main.nf")).toBeNull();
    expect(await service.readBytes("missing.bin")).toBeNull();
    const rows = fileTreeRows({
      files: listed(await service.listFiles()).files,
      registry: [],
      expanded: new Set(["assets"]),
    });
    expect(rows.find((r) => r.path === "assets/logo.png")).toMatchObject({
      kind: "file",
      binary: true,
      size: PNG.byteLength,
    });
  });

  it("F-407: moveFile and deleteFile of a folder carry binary files, and undo restores the bytes", async () => {
    const { service, summary } = await opened();
    const moved = await service.apply(
      { kind: "moveFile", path: "assets", newPath: "static" },
      summary.revision,
    );
    expect(moved.ok).toBe(true);
    expect(await paths(service)).toEqual([
      "main.nf",
      "static/img/b.png",
      "static/logo.png",
      "static/notes.txt",
    ]);
    expect(await service.readBytes("static/logo.png")).toEqual(PNG);
    expect(await service.readBytes("assets/logo.png")).toBeNull();
    const deleted = await service.apply(
      { kind: "deleteFile", path: "static" },
      moved.ok ? moved.revision : 0,
    );
    expect(deleted.ok).toBe(true);
    expect(await paths(service)).toEqual(["main.nf"]);
    const undone = await service.undo(deleted.ok ? deleted.revision : 0);
    expect(undone.ok).toBe(true);
    expect(await service.readBytes("static/img/b.png")).toEqual(PNG);
    const again = await service.undo(undone.ok ? undone.revision : 0);
    expect(again.ok).toBe(true);
    expect(await paths(service)).toContain("assets/logo.png");
    expect(await service.readBytes("assets/logo.png")).toEqual(PNG);
  });

  it("F-407: change results carry bytes for a binary file that undo or a move writes", async () => {
    const { service, summary } = await opened();
    const deleted = await service.apply(
      { kind: "deleteFile", path: "assets/logo.png" },
      summary.revision,
    );
    expect(deleted.ok && deleted.files).toEqual([
      { path: "assets/logo.png", text: null },
    ]);
    const undone = await service.undo(deleted.ok ? deleted.revision : 0);
    expect(undone.ok && undone.files).toEqual([
      { path: "assets/logo.png", text: null, bytes: PNG },
    ]);
  });

  it("F-407: text commands refuse a binary file", async () => {
    const { service, summary } = await opened();
    const refused = await service.apply(
      { kind: "replaceFileText", path: "assets/logo.png", text: "x" },
      summary.revision,
    );
    expect(refused).toMatchObject({
      ok: false,
      code: "invalid",
      message: "assets/logo.png is a binary file.",
    });
    const create = await service.apply(
      { kind: "createFile", path: "assets/logo.png" },
      summary.revision,
    );
    expect(create).toMatchObject({ ok: false, code: "invalid" });
    expect(await service.readBytes("assets/logo.png")).toEqual(PNG);
  });

  it("F-407: writeFiles with bytes adds a binary file and with null text deletes it", async () => {
    const { service } = await opened();
    await service.writeFiles([{ path: "new.bin", text: null, bytes: PNG }]);
    expect(await service.readBytes("new.bin")).toEqual(PNG);
    await service.writeFiles([{ path: "new.bin", text: null }]);
    expect(await service.readBytes("new.bin")).toBeNull();
  });
});
