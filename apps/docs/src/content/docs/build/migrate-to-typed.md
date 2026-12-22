---
title: Migrate legacy processes to typed
description: Convert a legacy DSL2 process to static typing one at a time, and see the change to every caller before you apply it.
---

Static typing lets Nextflow check your pipeline before it runs. nf-builder can convert a legacy process and update the code that reads its outputs. You choose when: no other edit converts a process.

## Convert a process

1. Double-click a legacy process.
2. Choose **Migrate to typed**. The button is there when the process can be converted and you haven't changed anything in the form yet.
3. Set a type for each input. A `path` input starts as `Path`. A `val` input needs a type from you, such as `String`.
4. Read the comparison of the old and new code, and the list of other files that change.
5. Choose **Confirm**.

The migration is one undo step.

## What changes

:::code-tabs
```nextflow label="Legacy"
process COUNT_READS {
    input:
    tuple val(id), path(reads)

    output:
    path 'counts.txt', emit: counts

    script:
    """
    wc -l ${reads} > counts.txt
    """
}
```

```nextflow label="Typed"
nextflow.enable.types = true

process COUNT_READS {
    input:
    tuple(id: String, reads: Path)

    output:
    counts = file('counts.txt')

    script:
    """
    wc -l ${reads} > counts.txt
    """
}
```
:::

If a process has several outputs, they become one record. Code that read `COUNT_READS.out.counts` then becomes `COUNT_READS.out.map { r -> r.counts }`, and nf-builder writes that for you.

## When the button is missing

A process can't be converted automatically if:

- its file has another legacy process or workflow, because Nextflow doesn't allow both styles in one script
- it uses `each`, `env`, `stdin`, `stdout`, `eval`, or a `when:` or `shell:` section
- an output is optional, goes to a topic, or matches files with a pattern such as `*.bam`
- it has several outputs, and one has no `emit:` name or a caller uses them other than by name
- it is called with a pipe (`|`)

You can still edit the process in its own style, or rewrite it in the **Code** tab.

## Mix typed and legacy code

You don't need to convert everything. A typed workflow can call a legacy process from another file, and a legacy workflow can call a typed one.
