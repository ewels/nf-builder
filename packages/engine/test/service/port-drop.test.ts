import { join } from "node:path";
import type { EditCommand, Projection } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type EngineRefusal,
  type PortDropResult,
  type ProjectChange,
} from "../../src";
import { installedPackVersions } from "../../src/packs";
import { readTree } from "../model/read-tree";

const version = installedPackVersions()[0] as string;
const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const entry = { path: "main.nf", workflow: null };

type Change = ProjectChange & { label?: string };
const change = (r: unknown): Change => {
  const x = r as { ok?: boolean; code?: string; message?: string };
  if (x.ok === false) throw new Error(`refused: ${x.code}: ${x.message}`);
  return r as Change;
};

async function open(tree = "f320-drop-start") {
  const files = readTree(join(cases, tree));
  const service = createEngineService();
  const summary = await service.open({ version, files });
  const texts = new Map(files.map((f) => [f.path, f.text]));
  let revision = summary.revision;
  const take = (r: unknown): Change => {
    const c = change(r);
    for (const f of c.files) {
      if (f.text === null) texts.delete(f.path);
      else texts.set(f.path, f.text);
    }
    revision = c.revision;
    return c;
  };
  const id = async (local: string) => {
    const r = (await service.project("main.nf", null)) as {
      projection: Projection;
    };
    const found = r.projection.nodes.find((n) => n.id.endsWith(`/${local}`));
    if (!found) throw new Error(`no node ${local}`);
    return found.id;
  };
  return {
    service,
    take,
    id,
    texts,
    get revision() {
      return revision;
    },
    snapshot: () => Object.fromEntries([...texts].sort()),
  };
}

const sameBytes = (tree: string) =>
  Object.fromEntries(
    readTree(join(cases, tree))
      .map((f) => [f.path, f.text] as const)
      .sort(),
  );

describe("F-320 portDropPlan service", () => {
  it("F-320 AR-23: the add and the connect are one undo step; undo restores every file byte for byte", async () => {
    for (const [target, golden] of [
      ["COUNT@1", "f320-drop-input"],
      ["TALLY@1", "f320-drop-take"],
    ] as const) {
      const p = await open();
      const base = p.snapshot();
      const plan = (await p.service.portDropPlan({
        ...entry,
        from: { node: await p.id("greeting_file"), port: "out" },
        node: await p.id(target),
      })) as PortDropResult;
      expect(plan.revision).toBe(p.revision);
      const group = { group: "drop", label: plan.label };
      for (const command of plan.commands as EditCommand[])
        p.take(await p.service.apply(command, p.revision, group));
      expect(p.snapshot()).toEqual(sameBytes(golden));
      const undone = p.take(await p.service.undo(p.revision));
      expect(undone.label).toBe(plan.label);
      expect(p.snapshot()).toEqual(base);
      p.take(await p.service.redo(p.revision));
      expect(p.snapshot()).toEqual(sameBytes(golden));
    }
  });

  it("F-320 ADR-0060: a refused Connect discards the add", async () => {
    const p = await open();
    const base = p.snapshot();
    const plan = (await p.service.portDropPlan({
      ...entry,
      from: { node: await p.id("greeting_file"), port: "out" },
      node: await p.id("COUNT@1"),
    })) as PortDropResult;
    const group = { group: "drop", label: plan.label };
    p.take(
      await p.service.apply(plan.commands[0] as EditCommand, p.revision, group),
    );
    // the connect names a node that isn't there any more
    const refused = (await p.service.apply(
      {
        kind: "connect",
        target: entry,
        from: { node: await p.id("greeting_file"), port: "out" },
        to: { node: await p.id("COUNT@1"), port: "nope" },
      },
      p.revision,
      group,
    )) as EngineRefusal;
    expect(refused.ok).toBe(false);
    p.take(await p.service.undo(p.revision, { discard: true }));
    expect(p.snapshot()).toEqual(base);
    expect((await p.service.redo(p.revision)) as EngineRefusal).toMatchObject({
      ok: false,
      code: "no-history",
    });
  });

  it("F-320: a refusal comes back as an engine refusal with its reason, and with no project", async () => {
    const none = await createEngineService().portDropPlan({
      ...entry,
      from: { node: "x", port: "out" },
      node: "y",
    });
    expect(none).toMatchObject({ ok: false, code: "no-project" });
    const p = await open();
    const self = await p.id("greeting_file");
    expect(
      await p.service.portDropPlan({
        ...entry,
        from: { node: self, port: "out" },
        node: self,
      }),
    ).toMatchObject({ ok: false, message: expect.stringMatching(/itself/) });
  });
});
