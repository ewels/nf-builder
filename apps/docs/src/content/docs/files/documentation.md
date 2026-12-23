---
title: Publish pipeline documentation
description: Add a GitHub Actions workflow that builds a documentation site for your pipeline with nf-docs and publishes it to GitHub Pages.
---

nf-builder can add a GitHub Actions workflow that turns your descriptions into a website. The site is built by [nf-docs](https://github.com/ewels/nf-docs) from the comments in the code and from `nextflow_schema.json`.

## Turn it on

- **In a new project:** leave **Publish docs to GitHub Pages** ticked.
- **In an existing project:** choose **Docs site** in the bar on the left. The page lists the files and says which are new. Choose the button under the list to add them.

This adds `docs/usage.md`, `docs/output.md` and `.github/workflows/docs.yml`, and a section in the README. Files that already exist are not changed.

## Edit the site in a preview

Once `.github/workflows/docs.yml` is in the project, the **Docs site** page shows a preview of the site: **Overview**, **Parameters**, **Workflows**, **Processes** and **Functions**, as far as the site has them.

Click a text and type. There is no edit mode. The toolbar and the usual shortcuts format headings, bold, italic, code, links, lists, quotes and code blocks, and so does typing Markdown such as `## ` or `**bold**`. Each change is saved to where nf-docs reads it:

- the README;
- titles, descriptions and help texts in `nextflow_schema.json`;
- the doc comment above a process, workflow or function.

Only what you edit is rewritten. In Markdown, HTML, alerts, task lists and images are kept as they are, and you change them in code. A doc comment is written again as a whole, in `@param` and `@return` form. A comment with text that has no place in that form, such as a line under `Inputs:` that is not a `- name: text` bullet or a second tag for the same name, is changed only on the lines you edit. Where that is not possible, the field is read-only or the change is refused, and you edit the comment in code.

Names, types and defaults are read-only here. Text in a registry module is read-only too. **Undo** at the top of the window takes back a burst of typing in one step.

Each part says where it is defined. Choose that link to open the file beside the preview.

**Usage** and **Output** edit `docs/usage.md` and `docs/output.md`. They stay in the repository: nf-docs doesn't publish them yet.

### See the code beside it

Choose **Split** (or press **S**) to show the code beside the preview. It shows the file of the field you are in and highlights its place, follows your edits, and you can type in it too. Choose **Preview** (or press **G**) to hide it.

### What the site leaves out

Some text is kept in your files but doesn't appear on the site. It is marked **Not on the site**, and you can still edit it. For example:

- group descriptions in the parameter schema;
- the `@param` and `@return` texts of functions;
- some process inputs and outputs, such as those with a type that isn't one plain word.

The site also leaves out the README's title and the badges under it, and the whole README if it has no line starting with `# `. In doc comments it runs paragraphs together and shows code blocks as ordinary text.

## Publishing

**Publishing**, at the foot of the page's list, shows the files and the step to take on GitHub. It also says which files are missing, with a button to add them.

## Set up GitHub once

1. [Push the project to GitHub](/nf-builder/share/github/).
2. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.

The site is then rebuilt on every push to the default branch.

## Write the descriptions

- Edit them in the preview on the **Docs site** page (above).
- Or describe processes, inputs and outputs in the [edit form](/nf-builder/build/edit-nodes/#documentation).
- Describe parameters in the [schema builder](/nf-builder/files/parameters/).

The **Suggestions** tab of the problems panel lists what still has no description. Choose **Describe…** to go to the right field.
