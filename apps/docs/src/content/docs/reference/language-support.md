---
title: Nextflow language support
description: Which Nextflow versions and syntax nf-builder supports, how it treats legacy DSL2 code, and the style of the code that it writes.
---

nf-builder supports Nextflow 26.10. Its grammar, checks and descriptions come from the Nextflow project, so they match what `nextflow lint` reports. New projects ask for `>=26.10.6` in `manifest.nextflowVersion`.

## Typed and legacy code

| | Typed | Legacy DSL2 |
|---|---|---|
| Open, edit and export | Yes | Yes |
| Draw on the canvas | Yes | Yes, with some types unknown |
| Create from the **Components** column | Yes | No |
| Edit in a form | Yes | Yes, and it stays legacy |

nf-builder never converts legacy code unless you ask it to. See [migrate to typed](/nf-builder/build/migrate-to-typed/).

## The code it writes

New code follows current Nextflow practice:

- a typed `params` block, and an `output` block in place of `publishDir`
- records for values that belong together
- tool versions sent to the `versions` topic
- lower-case `channel.` factories, and closures that name their parameters
- the formatting of `nextflow lint -format`

nf-builder formats only what it writes or what you edit in a form. The rest of a file stays as it was, including your comments.

## Code that is not drawn

Some code has no node, such as an `if` around a call or a complex closure. It appears as a grey code node with its inputs and outputs, and it is kept as written. With nothing selected, the details pane shows how much of the workflow is drawn.
