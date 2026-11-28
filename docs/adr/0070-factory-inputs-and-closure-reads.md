# 0070. Give channel factories inputs for the graph values their arguments read, and wire closure reads of `params`

- Status: Accepted (agent)
- Date: 2026-11-28

## Context

Maintainer feedback after MVP testing: in the Hello world template, `greetings = channel.of(params.greeting)` shows `params` and `channel.of` unconnected, which misrepresents the pipeline. The projection did this by design: LA-25 said a channel factory has no inputs ("arguments live in the popup"), ADR 0036 said "closures and factory arguments never wire", and `#addParams` added a `params` port for a closure's read without connecting it. Chains already give each argument that reads a graph value an input port (LA-24), and code nodes already wire the reads inside their closures (F-108, LA-27).

## Decision

- **Supersedes** the clause of [ADR 0036](0036-projection-node-keys-and-types.md) "closures and factory arguments never wire" (the rest of ADR 0036 stands), **amends LA-24 and LA-25**, and amends AR-10.
- **Factory arguments:** each argument of a channel factory whose value reads a graph value (`params.x`, a variable bound to a node) gets an input port and edge, as a chain argument does: id is the argument's 1-based position (`1`, `2`, ...), label is the catalogue parameter name (a variadic parameter covers the arguments after it), type null, solid edges carrying the source type. Literal-only arguments stay in the popup and get no port. Connect replaces an existing argument port's argument; a factory with no such argument has no port to connect to, and Disconnect clears the argument, as for chains.
- **Closure reads:** a chain node gets one input port per `params.x` its operators' closures read (id and label `params.x`, type null) and an indirect edge (`direct: false`, variable `params.x`) from the `params` port, as a code node's closure reads are wired. Closure reads of other variables are not wired, as before (F-108).
- Node keys, layout keys and the projection's shape do not change; only the ports and edges of factories and chains do.

## Consequences

- The canvas shows where parameters and channels feed factories and closures; visual baselines with such nodes change.
- Projection snapshots of factories with graph-reading arguments gain inputs and edges. Connection checks treat a null port type as unknown, so a factory port never blocks a connection.
- A closure that reads a channel or variable (not `params`) is still not wired; extending that is a separate decision.

## Alternatives

- Wire every closure read, not only `params`: wider, and contradicts F-108's chain assertion; deferred.
- Keep factories input-free and show `params` as a label: leaves the graph misleading.
