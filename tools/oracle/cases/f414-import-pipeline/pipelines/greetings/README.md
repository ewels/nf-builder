# greetings

A typed example pipeline for F-414: `NFCORE_GREETINGS` greets each name, and the entry workflow publishes the lines. The oracle case `f414-import-pipeline` is this repository imported into the blank template with the default review choices.

- `conf/base.config` and `conf/modules.config` hold only process settings, so the import includes them.
- `conf/test.config` sets params, which don't reach an included pipeline, so the import leaves it out.
