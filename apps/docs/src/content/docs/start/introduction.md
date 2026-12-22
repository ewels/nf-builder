---
title: What nf-builder is
description: What nf-builder does, who it is for, how the canvas and the code relate, and what it does not do.
---

nf-builder is a visual editor for [Nextflow](https://nextflow.io) pipelines. You work on a canvas of connected nodes, and the app writes the Nextflow code. It runs in your browser: there is nothing to install and no account to create.

## Who it is for

- **People who know their tools but not every corner of Nextflow.** Assemble a pipeline from registry modules and let forms handle the syntax.
- **People who write Nextflow every day.** Get an overview of an existing pipeline, make structural edits quickly, and move legacy code to modern syntax.
- **People who teach Nextflow.** Show how processes, channels and workflows fit together, with the code next to the picture.

## How the canvas and the code relate

The files are the truth, and the canvas is a view of them. When you connect two nodes, nf-builder rewrites the argument of a call. When you edit the code, the canvas redraws.

The bar on the left opens everything else in the project: its parameters, samplesheet, configuration, metro map and documentation site.

Keeping the files as the truth has three useful consequences:

- You can leave at any time. An exported project is an ordinary Nextflow pipeline with no dependency on nf-builder.
- You can mix styles. Draw one part, type another, and use whichever is faster.
- Nothing is lost. Code that the canvas can't draw as nodes appears as a code node and is kept as written.

nf-builder stores node positions in one extra file, `.nf-builder/layout.json`. Nextflow ignores it, and you can leave it out when you export.

## What it does not do

- **It does not run pipelines.** Export the project or push it to GitHub, then run it with Nextflow.
- **It does not support Nextflow versions before 26.10.** See [language support](/nf-builder/reference/language-support/).
- **It does not edit on small screens.** Below 1024 pixels wide, projects are read-only.

## Next step

[Build your first pipeline](/nf-builder/start/first-pipeline/), or [open one you already have](/nf-builder/start/open-a-pipeline/).
