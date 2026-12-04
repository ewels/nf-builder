// F-604: a typed process with every input and output shape Update from process reads: a tuple input, a Path list, Integer,
// Boolean and record-typed inputs, outputs with and without a declared type, a record(...) output and a topic.
// Syntax from https://github.com/nextflow-io/nextflow/blob/v26.10.7/docs/process-typed.mdx
nextflow.enable.types = true

record Sample {
    id: String
    reads: Path
}

process TYPED_STATS {
    input:
    tuple(meta: Map, fastq: Path)
    extras: List<Path>
    depth: Integer
    verbose: Boolean
    sample: Sample

    output:
    counts: Path = file('counts.txt')
    total: Integer = 3
    label = 'stats'
    summary = record(txt: file('summary.txt'), note: 'done')

    topic:
    'stats 1.0' >> 'versions'

    script:
    """
    wc -l < ${fastq} > counts.txt
    touch summary.txt
    """

    stub:
    """
    touch counts.txt summary.txt
    """
}
