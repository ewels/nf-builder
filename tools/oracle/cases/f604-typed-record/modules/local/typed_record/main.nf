// F-604: a typed process whose sole output is an unnamed record(...): Update from process lists its fields.
// Syntax from https://github.com/nextflow-io/nextflow/blob/v26.10.7/docs/process-typed.mdx
nextflow.enable.types = true

process TYPED_RECORD {
    input:
    sample: Record
    names: List<String>

    output:
    record(meta: sample.meta, out: file('o.txt'))

    script:
    """
    touch o.txt
    """

    stub:
    """
    touch o.txt
    """
}
