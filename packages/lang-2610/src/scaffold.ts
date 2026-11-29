// New-file templates for Nextflow 26.10 (LA-02, LA-12). The typed process shape follows
// https://github.com/nextflow-io/nextflow/blob/v26.10.7/docs/process-typed.mdx; the oracle cases f111-edits-typed and
// f111-edits-legacy lint and stub-run projects that include such modules, and the template is a printer fixed point
// (ADR 0032).
import type { Scaffold } from "@nf-builder/lang-core";

export const scaffold: Scaffold = {
  process: (name) =>
    `nextflow.enable.types = true

process ${name} {
    script:
    """
    echo '${name}'
    """
}
`,
  workflow: (name) =>
    `nextflow.enable.types = true

workflow ${name} {
}
`,
  execProcess: (name) =>
    `nextflow.enable.types = true

process ${name} {
    exec:
    println('${name}')
}
`,
  // model name from https://docs.seqera.io/nextflow/agent; agents have no stub section, so the oracle's run fails
  agent: (name) =>
    `nextflow.enable.types = true

agent ${name} {
    model 'openai/gpt-5-mini'

    output:
    stdout()

    prompt:
    """
    Say hello.
    """
}
`,
  record: (name) =>
    `record ${name} {
    id: String
}
`,
  enumType: (name) =>
    `enum ${name} {
    VALUE,
}
`,
  func: (name) =>
    `def ${name}() {
}
`,
};
