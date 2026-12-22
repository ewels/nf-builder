---
title: Add components
description: What the component palette offers, how to add each kind of component to a workflow, and the code that nf-builder writes for it.
---

The **Components** column lists everything you can add to a pipeline. Press <kbd>/</kbd> to search it.

## Add a component

Drag a component onto the canvas. From the keyboard, focus the component and press <kbd>Enter</kbd>: it goes to the centre of the view.

Operators are different, because they belong on a channel. Drop an operator on a line to insert it there. From the keyboard, select the line first.

## What you can add

| Group | Components |
|---|---|
| Processes | Process, Exec process, Agent (a preview feature in Nextflow) |
| Workflows | Workflow, Include pipeline |
| Params & outputs | Params, Output |
| Channel factories | `of`, `fromPath`, `fromList`, `value`, `empty`, `topic`, `interval`, `watchPath`, `fromLineage` |
| Operators | `map`, `flatMap`, `filter`, `unique`, `until`, `combine`, `join`, `mix`, `collect`, `groupBy`, `reduce`, `view`, `subscribe` |
| Types, functions & includes | Record, Enum, Function, Include |
| Plugins & config | Plugins and the main configuration scopes |

The palette offers only modern syntax. Operators that Nextflow doesn't recommend for typed code, such as `branch` and `multiMap`, still open and work in pipelines that use them.

When a project has its own processes and workflows, they come first, under **This project**. Below everything is the [registry](/nf-builder/build/registry/).

## Where new code goes

A new process or workflow gets its own file, and nf-builder adds the include and the call:

```nextflow title="modules/local/align_reads/main.nf"
nextflow.enable.types = true

process ALIGN_READS {
    input:
    reads: Path

    output:
    file('*.bam')

    script:
    """
    align ${reads}
    """
}
```

Processes go to `modules/local/<name>/main.nf` and workflows to `subworkflows/local/<name>/main.nf`. If you rename the process, the folder is renamed too.

:::note
Nextflow doesn't allow typed and legacy definitions in the same script. Separate files let you add typed processes to a legacy pipeline.
:::
