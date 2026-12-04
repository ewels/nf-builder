nextflow.enable.types = true

process U2 {
    input:
    reads: Path

    output:
    file('x')

    script:
    "true"
}
