// F-322: a process with one path input and one emit output, called by legacy code.
nextflow.enable.types = true

process LEGACY_SOLE {
    input:
    reads: Path

    output:
    versions = file('versions.txt')

    script:
    """
    wc -l < ${reads} > versions.txt
    """

    stub:
    """
    touch versions.txt
    """
}
