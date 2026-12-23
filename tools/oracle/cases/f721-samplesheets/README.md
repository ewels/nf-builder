# Two samplesheets

The Samplesheet to MultiQC pipeline with two params that each name a samplesheet schema, and one schema that no param names (F-721).

- `reads` is checked against `assets/schema_fubar.json` and reads `assets/samplesheet.csv`.
- `contrasts` is checked against `assets/schema_contrasts.json` and reads `assets/contrasts.csv`.
- `assets/schema_input.json` is linked to nothing.

Run it with `nextflow run . -profile test`.
