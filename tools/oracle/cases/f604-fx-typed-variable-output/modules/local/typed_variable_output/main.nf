nextflow.enable.types = true

process U3 {
    input:
    reads: Path

    output:
    reads

    script:
    "true"
}
