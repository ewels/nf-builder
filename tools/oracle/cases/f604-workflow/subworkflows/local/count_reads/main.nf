// F-604: a subworkflow with two takes and two emits; Update from process reads them as inputs and outputs.
// Syntax from https://github.com/nextflow-io/nextflow/blob/v26.10.7/docs/workflow.mdx
workflow COUNT_READS {
    take:
    ch_reads
    ch_labels

    main:
    counted = ch_reads.map { f -> f.name }

    emit:
    counts = counted
    labels = ch_labels
}
