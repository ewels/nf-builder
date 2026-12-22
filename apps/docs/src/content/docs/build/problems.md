---
title: Find and fix problems
description: How nf-builder reports errors, warnings and suggestions while you work, and how to fix them from the problems panel.
---

nf-builder checks the project as you work, with the same rules as `nextflow lint`. The status bar shows the number of problems and suggestions. Choose either count to open the problems panel.

## What the levels mean

| Level | Meaning | Examples |
|---|---|---|
| Error | Nextflow would reject the code | A syntax error, an undefined name, a missing argument, types that don't match |
| Warning | Deprecated, or probably a mistake | `Channel.of` with a capital letter, a `when:` section, a process output that nothing uses |
| Suggestion | It works, but a better form exists | A legacy process, `publishDir` in place of workflow outputs, a missing description |

Suggestions are not counted as problems. You can ignore them.

## Fix a problem

Choose a row to go to the code. Many rows also have a quick fix, such as **Describe…** for a missing description. Every fix is one undo step.

You can filter the list by level, or by text in the message, path or rule. Problems in registry modules are listed separately, after your own files.

## What the checks can't tell you

The checks read the code. They don't run it, so a wrong command inside a script is not found. Before you share a pipeline, run it with test data, or check its structure quickly with:

```sh
nextflow run . -stub
```
