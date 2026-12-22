---
title: Describe modules with meta.yml
description: Edit a module's meta.yml in a form, and update its inputs and outputs from the process.
---

`meta.yml` describes a module: what it does, which tools it uses, and what its inputs and outputs are. You need it if you want to publish the module, for example to nf-core or the Nextflow registry.

## Edit the file

Open a `meta.yml` from the **Files** tab. The form has the name, description, keywords, authors, maintainers, tools, inputs and outputs. **Split** and **Code** show the YAML.

nf-builder checks the file with the same messages as Nextflow. For example, it reports when the number of inputs differs from the process, or when a description is still a placeholder.

## Update it from the process

When you change the inputs or outputs of the process, choose **Update from process**. nf-builder rewrites those parts of `meta.yml`, as `nextflow module spec` does, and shows you the difference first. Your descriptions are kept, and so is the rest of the file.

The `meta.yml` of a [registry module](/nf-builder/build/registry/) is read-only. Make a local copy to change it.
