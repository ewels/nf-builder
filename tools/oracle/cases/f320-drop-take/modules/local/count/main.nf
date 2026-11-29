nextflow.enable.types = true

/**
 * Writes a count to a text file.
 */
process COUNT {
    output:
    file('count.txt')

    script:
    """
    echo 1 > count.txt
    """
}
