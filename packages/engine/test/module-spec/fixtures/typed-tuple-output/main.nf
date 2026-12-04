nextflow.enable.types = true

process U1 {
    input:
    meta: Map
    reads: Path

    output:
    tuple(meta, file('x'), 'lit', reads, reads.name)

    script:
    "true"
}
