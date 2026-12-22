---
title: Edit the code
description: Edit any file in the built-in code editor, see the canvas follow, format code as Nextflow does, and manage the files of the project.
---

You can write as much of the pipeline by hand as you like. The canvas follows the code.

## Edit a workflow's code

Press <kbd>C</kbd> for the code of the open workflow's file, or <kbd>S</kbd> to see the code and the canvas together. Changes are applied as you type, exactly as you typed them.

While the code has a syntax error, the editor keeps your text and marks the error. The canvas and the saved file stay at the last version that worked.

:::caution
Text with a syntax error is not saved. It is lost if you reload the page or open another project, and the browser asks before you leave.
:::

## Edit one declaration

The **Code** tab of a node's [edit form](/nf-builder/build/edit-nodes/) shows only that process, function or block. It checks your change against the rest of the project before you apply it, and tells you if a call would break.

**Format** formats the code as `nextflow lint -format` does. nf-builder also formats what its forms write, but it never reformats code that you didn't edit.

## Get help in the editor

Hover over a directive, operator, function or type to see its description. To show it from the keyboard, press <kbd>Ctrl</kbd>+<kbd>K</kbd> and then <kbd>Ctrl</kbd>+<kbd>I</kbd> (<kbd>⌘</kbd> on a Mac).

## Work with files

The **Files** tab in the left column shows the whole project. You can:

- create files and folders, or upload them
- drop files or a zip onto the tree to add them
- rename (<kbd>F2</kbd>), move and delete files; includes that point to a moved file are updated

To find a file, type in the search box at the top. The tree becomes a flat list of matching files. Type part of a name or path, or a glob:

| Search | Finds |
|---|---|
| `fastqc` | Files with `fastqc` in their path |
| `*.config` | Files with that ending, in any folder |
| `modules/**/main.nf` | Every `main.nf` below a `modules` folder |
| `/*.nf` | Scripts at the top of the project only |
| `*.{yml,json} !/modules/` | YAML and JSON files outside the project's `modules` folder |

Upper and lower case are the same. Press <kbd>Escape</kbd> to go back to the tree.

Each file opens in the editor that suits it: `nextflow.config`, the schema files and the metro map open on their own page, Markdown opens with a preview, and other text in a code editor. Binary files are kept and exported, but can't be opened.

Uploading files clears the undo history. Everything else in the list can be undone.
