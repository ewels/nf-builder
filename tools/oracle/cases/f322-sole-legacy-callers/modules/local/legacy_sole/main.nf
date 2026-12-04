// F-322: a process with one path input and one emit output, called by legacy code.
process LEGACY_SOLE {
    input:
    path reads

    output:
    path 'versions.txt', emit: versions

    script:
    """
    wc -l < ${reads} > versions.txt
    """

    stub:
    """
    touch versions.txt
    """
}
