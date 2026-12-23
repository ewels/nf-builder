import { describe, expect, it } from "vitest";
import {
  formatMetroMap,
  isHandEdited,
  METRO_HEADER_PREFIX,
  readMetroHeader,
} from "../../src/metro/format";
import { stateFor } from "../edit/helpers";
import { BRANCHING, graphOf, settingsOf } from "./project";

describe("F-607 metro format", () => {
  it("F-607 FI-52: line 1 is the marker with sha256 of the rest; readMetroHeader and isHandEdited detect an edit", async () => {
    const text = formatMetroMap(
      graphOf(await stateFor({ "main.nf": BRANCHING })),
    );
    const [first] = text.split("\n") as [string];
    expect(first.startsWith(METRO_HEADER_PREFIX)).toBe(true);
    expect(first.slice(METRO_HEADER_PREFIX.length)).toMatch(/^[0-9a-f]{64}$/);
    const header = readMetroHeader(text);
    expect(header?.hash).toBe(header?.bodyHash);
    expect(isHandEdited(text)).toBe(false);
    expect(isHandEdited(text.replace("a[A]", "a[AA]"))).toBe(true);
    expect(readMetroHeader("graph LR\n")).toBeNull();
    expect(isHandEdited("graph LR\n")).toBe(false);
  });

  it("F-607 FI-50: title from manifest.name, no title line when unset", async () => {
    const state = await stateFor({ "main.nf": BRANCHING });
    expect(formatMetroMap(graphOf(state))).not.toContain("%%metro title:");
    const titled = formatMetroMap(graphOf(state, "my-pipe"));
    expect(titled).toContain("%%metro title: my-pipe\n");
  });

  it("F-607 FI-50: output is deterministic and shaped for nf-metro", async () => {
    const state = await stateFor({ "main.nf": BRANCHING });
    const a = formatMetroMap(graphOf(state));
    expect(formatMetroMap(graphOf(state))).toBe(a);
    expect(a.split("\n").slice(1)).toEqual([
      "%%metro line: main | Main | #4f7cff",
      "%%metro line: l2 | To C | #d95f02",
      "graph LR",
      "    a[A]",
      "    b[B]",
      "    c[C]",
      "    d[D]",
      "    a -->|main| b",
      "    a -->|l2| c",
      "    b -->|main| d",
      "",
    ]);
  });

  it("F-723 FI-52: the marker names the workflow hash only with settings", async () => {
    const graph = graphOf(await stateFor({ "main.nf": BRANCHING }));
    const plain = formatMetroMap(graph);
    expect(readMetroHeader(plain)?.workflowHash).toBeNull();
    const styled = formatMetroMap(graph, {
      ...settingsOf(graph, {}),
      style: "seqera",
      legend: "none",
    });
    expect(styled.split("\n")[0]).toBe(
      `${METRO_HEADER_PREFIX}${readMetroHeader(styled)?.bodyHash} workflow:${readMetroHeader(plain)?.hash}`,
    );
    expect(isHandEdited(styled)).toBe(false);
    expect(styled.split("\n").slice(1, 3)).toEqual([
      "%%metro style: seqera",
      "%%metro legend: none",
    ]);
  });

  it("F-723 FI-52: an older build reads a map with a workflow hash as edited by hand, without failing", async () => {
    const graph = graphOf(await stateFor({ "main.nf": BRANCHING }));
    const styled = formatMetroMap(graph, {
      ...settingsOf(graph, {}),
      style: "seqera",
    });
    // readMetroHeader as it was before F-723: everything after the prefix is the hash
    const end = styled.indexOf("\n");
    const hash = styled.slice(METRO_HEADER_PREFIX.length, end).trim();
    expect(hash).not.toBe(readMetroHeader(styled)?.bodyHash);
  });
});
