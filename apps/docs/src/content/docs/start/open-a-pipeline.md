---
title: Open an existing pipeline
description: Import a Nextflow pipeline from a GitHub repository or a zip file, choose which files to skip, and read the import report.
---

You can open any Nextflow pipeline, typed or legacy. Import never fails because of code that nf-builder can't model: it keeps that code as written.

## Import from GitHub

1. Choose **New project…**, then **Import**.
2. Enter a repository. All of these work:
   - `nf-core/rnaseq`
   - `nf-core/rnaseq@3.18.0`
   - `https://github.com/nf-core/rnaseq/tree/dev`
3. Optionally enter a branch, tag or commit. If you leave it empty, you get the default branch.
4. Choose **Review**, check the summary, then choose **Create**.

Only `github.com` is supported, and the whole repository is imported.

GitHub limits how often you can use its API without signing in. For a private repository, or if you reach the limit, [connect your GitHub account](/nf-builder/share/github/#connect-your-account).

## Import from a zip file

Choose the zip file on the same **Import** page. If everything in the zip is inside one folder, nf-builder removes that folder.

## Choose what to skip

The review step shows how many files will be imported, how many will be skipped, and why. The ignore list uses `.gitignore` syntax, and you can edit it before you create the project. By default it skips run output (`work/`, `results/`, `.nextflow*`), test data folders, `.git/` and `node_modules/`.

Text files over 1 MB and binary files over 10 MB are always skipped. Skipped files are missing from an export, so check the list if your pipeline needs them. See [limits](/nf-builder/reference/limits/) for the rest.

## Read the import report

After the import, a report shows:

- **Parse failures:** files with code that could not be read completely. That code is kept as text.
- **Legacy syntax:** how many processes and workflows use legacy syntax. They still work, and you can [migrate them one at a time](/nf-builder/build/migrate-to-typed/).
- **Suggestions:** places where a more modern form exists. None of them stops the pipeline from running.

## Include a pipeline inside another

To use a whole pipeline as one step of the project you have open, add **Include pipeline** from the **Workflows** group instead. It takes a pipeline from this project or from GitHub.

Both pipelines must use static typing, because Nextflow 26.10 includes a whole pipeline only then. nf-builder shows the pipeline's parameters and config files for review, copies it to `pipelines/<name>/`, and adds its parameters to your `params` block. You can then set them on the command line as `--<name>.<parameter>`.
