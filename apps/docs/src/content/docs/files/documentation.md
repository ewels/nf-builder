---
title: Publish pipeline documentation
description: Add a GitHub Actions workflow that builds a documentation site for your pipeline with nf-docs and publishes it to GitHub Pages.
---

nf-builder can add a GitHub Actions workflow that turns your descriptions into a website. The site is built by [nf-docs](https://github.com/ewels/nf-docs) from the comments in the code and from `nextflow_schema.json`.

## Turn it on

- **In a new project:** leave **Publish docs to GitHub Pages** ticked.
- **In an existing project:** choose **Docs site** in the bar on the left. The page lists the files and says which are new. Choose the button under the list to add them.

This adds `docs/usage.md`, `docs/output.md` and `.github/workflows/docs.yml`, and a section in the README. Files that already exist are not changed.

## Set up GitHub once

1. [Push the project to GitHub](/nf-builder/share/github/).
2. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.

The site is then rebuilt on every push to the default branch.

## Write the descriptions

- Describe processes, inputs and outputs in the [edit form](/nf-builder/build/edit-nodes/#documentation).
- Describe parameters in the [schema builder](/nf-builder/files/parameters/).

The **Suggestions** tab of the problems panel lists what still has no description. Choose **Describe…** to go to the right field.
