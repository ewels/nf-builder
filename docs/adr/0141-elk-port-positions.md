# 0141. Give ELK the real position of every port

- Status: Accepted (agent)
- Date: 2026-12-26

## Context

ADR 0052 has ELK place nodes with "fixed port order", and the graph gave each port its row number as its index. ELK orders ports clockwise around a node, so on the left side a rising index runs from bottom to top. ELK therefore untangled the edges of a node whose inputs were upside down. Takes feeding a node came out in reverse order, and all their edges crossed (`PIPELINE_COMPLETION` in the nf-core pipelines).

Options were measured on the 138 workflows with edges and more than two nodes in the pinned corpus and nf-core/atacseq. Crossings and edges behind nodes were counted on the curves as React Flow draws them.

| 121 workflows under 60 nodes | Crossings | Workflows with none | Edges behind a node | Better / worse than before |
|---|---|---|---|---|
| Before | 5435 | 11 | 802 | |
| Index reversed on the left side | 4215 | 36 | 746 | 96 / 8 |
| Fixed port positions | 4104 | 37 | 718 | 95 / 11 |
| Fixed positions, network simplex placement | 3460 | 39 | 775 | 100 / 5 |

On the 17 larger workflows, fixed positions take the crossings from 37,216 to 34,887 in about the same time (14 better, 3 worse).

## Decision

This amends ADR 0052's Placement point: ports have fixed positions (`FIXED_POS`) instead of a fixed order. The graph already held each port's x and y. No index is sent. As before (ADR 0052), the positions are those with port labels shown and chains collapsed.

Stored positions don't move. A workflow laid out before this change keeps its layout until the user runs Auto-layout.

## Consequences

- Sarek's `PIPELINE_COMPLETION` goes from 19 crossings to none.
- Canvas baselines with a multi-input node change (ADR 0021).
- All inputs of a collapsed chain share one point, so ELK can't tell their order. Nodes feeding a chain with several inputs can still be in reverse, which shows as crossings when the chain is expanded. Listing the left ports in reverse fixes most of these but adds crossings and edges behind nodes elsewhere (4104 to 4242, and 718 to 788).
- An edge can still pass behind a node, because React Flow draws its own curves instead of ELK's routes (ADR 0052).

## Alternatives

- **Reversing the index:** slightly worse, as ELK may still place the ports elsewhere on the side than where they are drawn.
- **Network simplex node placement:** fewer crossings, but more edges behind nodes, and 13.6 s instead of 0.7 s on a workflow of 107 nodes. It would need a size limit.
- **Code nodes with no inputs in the first column:** clears the last edges behind nodes in sarek's `PIPELINE_COMPLETION`, but makes others worse (`ATACSEQ`: 2288 to 2966 crossings). Limiting it to code nodes that share a reader with a take had mixed results too.
